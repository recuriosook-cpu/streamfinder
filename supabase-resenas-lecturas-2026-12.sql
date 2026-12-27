-- ================================================================
-- GLYNBOX — Lecturas de las reseñas y reseña destacada (diciembre 2026)
-- Correr ANTES de publicar la web y la app que lo usan.
-- ================================================================
--
-- 1. Lecturas. `resena_lecturas` guarda quién vio cada reseña y qué día (una
--    fila por persona, reseña y día) y se borra a los 8 días: alcanza para no
--    contar dos veces y para el aviso del domingo. El número que se muestra es
--    `resena_lecturas_total`, que sólo suma. No es una columna de `reviews`
--    porque ahí el autor puede editar su propia fila, y porque cada lectura
--    movería `updated_at` (la imagen para compartir y el lastmod).
--    Las anota /api/track, que es el que sabe si es un bot.
-- 2. Reseña destacada. Una por título, elegida en /admin/recomendaciones.
-- 3. Dos avisos nuevos, con un interruptor (`lecturas`): 'resena_leida' (el
--    domingo) y 'resena_destacada' (al elegirla).
-- 4. ultimas_resenas() trae las lecturas y pone primero la última destacada.
--    Las versiones viejas de la app ignoran las columnas de más.
--
-- Todo en una transacción: si algo falla, no cambia nada.

BEGIN;

-- ── 1. Lecturas ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.resena_lecturas (
  dia       date NOT NULL,
  review_id uuid NOT NULL REFERENCES public.reviews(id) ON DELETE CASCADE,
  -- El usuario, o md5 del id de instalación si no tiene sesión.
  persona   uuid NOT NULL,
  PRIMARY KEY (dia, review_id, persona)
);
ALTER TABLE public.resena_lecturas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.resena_lecturas FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.resena_lecturas TO service_role;

CREATE TABLE IF NOT EXISTS public.resena_lecturas_total (
  review_id uuid PRIMARY KEY REFERENCES public.reviews(id) ON DELETE CASCADE,
  lecturas  integer NOT NULL DEFAULT 0
);
ALTER TABLE public.resena_lecturas_total ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Lecturas visibles para todos" ON public.resena_lecturas_total;
CREATE POLICY "Lecturas visibles para todos" ON public.resena_lecturas_total FOR SELECT USING (true);
REVOKE ALL ON public.resena_lecturas_total FROM anon, authenticated;
GRANT SELECT ON public.resena_lecturas_total TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.resena_lecturas_total TO service_role;

-- El día, en hora de Argentina.
CREATE OR REPLACE FUNCTION public.lecturas_hoy()
RETURNS date LANGUAGE sql STABLE SET search_path TO 'public'
AS $$ SELECT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date $$;

-- Anota un lote: [{ "r": reseña, "u": usuario o null, "a": id de instalación }].
-- Devuelve cuántas eran nuevas. No cuentan el autor ni las reseñas sin texto.
CREATE OR REPLACE FUNCTION public.registrar_lecturas(p_lote jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_nuevas integer;
BEGIN
  WITH entrada AS (
    SELECT DISTINCT (x->>'r')::uuid AS review_id,
           coalesce((x->>'u')::uuid, md5(x->>'a')::uuid) AS persona
    FROM jsonb_array_elements(p_lote) x
    WHERE x->>'u' IS NOT NULL OR x->>'a' IS NOT NULL
  ),
  nuevas AS (
    INSERT INTO resena_lecturas (dia, review_id, persona)
    SELECT lecturas_hoy(), e.review_id, e.persona
    FROM entrada e
    JOIN reviews r ON r.id = e.review_id
    WHERE r.user_id <> e.persona
      AND btrim(coalesce(r.body, '')) <> ''
    -- Siempre en el mismo orden: dos lotes a la vez no se traban entre sí.
    ORDER BY e.review_id, e.persona
    ON CONFLICT DO NOTHING
    RETURNING review_id
  ),
  sumadas AS (
    INSERT INTO resena_lecturas_total AS t (review_id, lecturas)
    SELECT review_id, count(*) FROM nuevas GROUP BY review_id ORDER BY review_id
    ON CONFLICT (review_id) DO UPDATE SET lecturas = t.lecturas + excluded.lecturas
    RETURNING 1
  )
  SELECT count(*) INTO v_nuevas FROM nuevas;
  RETURN v_nuevas;
END;
$$;

-- Cada hora, después de `glynbox-eventos-rafagas` (:05): resta las de las
-- visitas que recién ahora se marcaron como bot, y borra lo de más de 8 días.
CREATE OR REPLACE FUNCTION public.lecturas_limpiar()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_sacadas integer;
BEGIN
  WITH bots AS (
    SELECT DISTINCT md5(anon_id)::uuid AS persona
    FROM analytics_events
    WHERE is_bot = true AND user_id IS NULL
      AND created_at > now() - interval '5 hours'
  ),
  fuera AS (
    DELETE FROM resena_lecturas l
    USING bots b
    WHERE l.persona = b.persona AND l.dia >= lecturas_hoy() - 1
    RETURNING l.review_id
  ),
  resta AS (
    UPDATE resena_lecturas_total t
    SET lecturas = greatest(0, t.lecturas - f.n)
    FROM (SELECT review_id, count(*)::integer AS n FROM fuera GROUP BY review_id) f
    WHERE t.review_id = f.review_id
    RETURNING 1
  )
  SELECT count(*) INTO v_sacadas FROM fuera;

  DELETE FROM resena_lecturas WHERE dia < lecturas_hoy() - 8;
  RETURN v_sacadas;
END;
$$;

-- La reseña más leída de cada autor en los últimos 7 días, si la leyeron MÁS de
-- `p_minimo` personas distintas. Una fila por autor.
CREATE OR REPLACE FUNCTION public.lecturas_de_la_semana(p_minimo integer DEFAULT 20)
RETURNS TABLE (user_id uuid, review_id uuid, title text, personas integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT DISTINCT ON (r.user_id) r.user_id, r.id, r.title, s.personas
  FROM (
    SELECT l.review_id, count(DISTINCT l.persona)::integer AS personas
    FROM resena_lecturas l
    WHERE l.dia > lecturas_hoy() - 7
    GROUP BY l.review_id
    HAVING count(DISTINCT l.persona) > p_minimo
  ) s
  JOIN reviews r ON r.id = s.review_id
  JOIN profiles p ON p.id = r.user_id
  WHERE NOT coalesce(p.blocked, false)
  ORDER BY r.user_id, s.personas DESC, r.created_at DESC;
$$;

-- ── 2. Reseña destacada ──────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.resenas_destacadas (
  review_id   uuid PRIMARY KEY REFERENCES public.reviews(id) ON DELETE CASCADE,
  media_type  text NOT NULL,
  media_id    integer NOT NULL,
  elegida_en  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (media_type, media_id)
);
ALTER TABLE public.resenas_destacadas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Destacadas visibles para todos" ON public.resenas_destacadas;
CREATE POLICY "Destacadas visibles para todos" ON public.resenas_destacadas FOR SELECT USING (true);
REVOKE ALL ON public.resenas_destacadas FROM anon, authenticated;
GRANT SELECT ON public.resenas_destacadas TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.resenas_destacadas TO service_role;

-- ── 3. Avisos ────────────────────────────────────────────────────

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type = ANY (ARRAY[
  'Follow', 'follow', 'level_up', 'new_release', 'actor_birthday', 'like', 'reply', 'comment',
  'mention', 'review_comment', 'review_like', 'comment_reply', 'list_like', 'list_comment',
  'list_duplicate', 'famoso_proyecto', 'famoso_disponible', 'watchlist_disponible',
  'resena_leida', 'resena_destacada'
]::text[]));

-- La misma de producción (27/12/2026) más los dos tipos nuevos.
CREATE OR REPLACE FUNCTION public.notificaciones_respetan_preferencias()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_clave TEXT;
BEGIN
  v_clave := CASE lower(NEW.type)
    WHEN 'follow'               THEN 'follows'
    WHEN 'review_like'          THEN 'likes'
    WHEN 'like'                 THEN 'likes'
    WHEN 'list_like'            THEN 'likes'
    WHEN 'list_duplicate'       THEN 'likes'
    WHEN 'review_comment'       THEN 'comments'
    WHEN 'comment'              THEN 'comments'
    WHEN 'list_comment'         THEN 'comments'
    WHEN 'comment_reply'        THEN 'replies'
    WHEN 'reply'                THEN 'replies'
    WHEN 'mention'              THEN 'mentions'
    WHEN 'level_up'             THEN 'level_up'
    WHEN 'actor_birthday'       THEN 'actor_birthday'
    WHEN 'new_release'          THEN 'new_release'
    WHEN 'famoso_proyecto'      THEN 'famosos_proyectos'
    WHEN 'famoso_disponible'    THEN 'disponibilidad'
    WHEN 'watchlist_disponible' THEN 'disponibilidad'
    WHEN 'resena_leida'         THEN 'lecturas'
    WHEN 'resena_destacada'     THEN 'lecturas'
    ELSE NULL
  END;

  IF v_clave IS NOT NULL AND EXISTS (
    SELECT 1 FROM profiles
    WHERE id = NEW.user_id
      AND notification_preferences ->> v_clave = 'false'
  ) THEN
    RETURN NULL;
  END IF;

  RETURN NEW;
END;
$function$;

-- Marca una reseña como la destacada de su título (reemplaza a la que hubiera)
-- y le avisa al autor, una sola vez por reseña aunque se saque y se vuelva a
-- poner. La push la manda el webhook de `notifications`.
CREATE OR REPLACE FUNCTION public.destacar_resena(p_review uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v reviews%ROWTYPE;
  v_filas integer := 0;
BEGIN
  SELECT * INTO v FROM reviews WHERE id = p_review;
  IF NOT FOUND THEN RETURN NULL; END IF;

  DELETE FROM resenas_destacadas WHERE media_type = v.media_type AND media_id = v.media_id;
  INSERT INTO resenas_destacadas (review_id, media_type, media_id) VALUES (v.id, v.media_type, v.media_id);

  IF NOT EXISTS (SELECT 1 FROM notifications WHERE user_id = v.user_id AND type = 'resena_destacada' AND review_id = v.id) THEN
    INSERT INTO notifications (user_id, type, review_id, review_title, read)
    VALUES (v.user_id, 'resena_destacada', v.id, v.title, false);
    GET DIAGNOSTICS v_filas = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object('media_type', v.media_type, 'media_id', v.media_id, 'avisado', v_filas > 0);
END;
$$;

-- Los títulos con reseñas escritas por usuarios, para elegir en el panel. Sin
-- búsqueda, los que más tienen. Sin mirar acentos ni mayúsculas.
CREATE OR REPLACE FUNCTION public.titulos_con_resenas(p_buscar text, p_excluir uuid, p_limite integer DEFAULT 20)
RETURNS TABLE (media_type text, media_id integer, title text, poster_path text, resenas integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT r.media_type, r.media_id, (array_agg(r.title ORDER BY r.created_at DESC))[1],
         (array_agg(r.poster_path ORDER BY r.created_at DESC) FILTER (WHERE r.poster_path IS NOT NULL))[1],
         count(*)::integer
  FROM reviews r
  WHERE btrim(coalesce(r.body, '')) <> '' AND r.user_id <> p_excluir
  GROUP BY r.media_type, r.media_id
  HAVING coalesce(btrim(p_buscar), '') = '' OR bool_or(
    position(translate(lower(btrim(p_buscar)), 'áéíóúüñ', 'aeiouun') IN translate(lower(r.title), 'áéíóúüñ', 'aeiouun')) > 0)
  ORDER BY count(*) DESC, max(r.created_at) DESC
  LIMIT least(greatest(p_limite, 1), 50);
$$;

-- ── 4. Últimas reseñas ───────────────────────────────────────────

-- Cambian las columnas que devuelve, así que hay que borrarla y crearla. Los
-- filtros son los de supabase-resenas-2026-12.sql de glynbox-mobile, y también
-- corren para la destacada: si no los pasa, no sale en el inicio.
DROP FUNCTION IF EXISTS public.ultimas_resenas(integer);
CREATE FUNCTION public.ultimas_resenas(p_limite integer DEFAULT 15)
RETURNS TABLE (
  id uuid, user_id uuid, media_id integer, media_type text, title text, poster_path text,
  rating numeric, body text, body_en text, created_at timestamptz,
  username text, display_name text, avatar_url text,
  lecturas integer, destacada boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH ultima AS (
    SELECT d.review_id FROM resenas_destacadas d ORDER BY d.elegida_en DESC LIMIT 1
  ),
  bolsa AS (
    (SELECT r.*, false AS destacada FROM reviews r
     WHERE r.body IS NOT NULL
       AND char_length(btrim(r.body)) >= 10
       AND NOT coalesce(r.has_spoiler, false)
       AND r.id NOT IN (SELECT u.review_id FROM ultima u)
     ORDER BY r.created_at DESC, r.id DESC
     -- Sobra para llenar 15 con los filtros de abajo, sin recorrer la tabla.
     LIMIT 400)
    UNION ALL
    SELECT r.*, true FROM reviews r JOIN ultima u ON u.review_id = r.id
    WHERE r.body IS NOT NULL
      AND char_length(btrim(r.body)) >= 10
      AND NOT coalesce(r.has_spoiler, false)
  ),
  candidatas AS (
    SELECT r.id, r.user_id, r.media_id, r.media_type, r.title, r.poster_path, r.rating,
           left(btrim(r.body), 280) AS body,
           left(btrim(r.body_en), 280) AS body_en,
           r.created_at, p.username, p.display_name, p.avatar_url, r.destacada,
           row_number() OVER (PARTITION BY r.user_id, r.destacada ORDER BY r.created_at DESC) AS n_autor
    FROM bolsa r
    JOIN profiles p ON p.id = r.user_id
    WHERE NOT coalesce(p.blocked, false)
      AND NOT coalesce(p.hide_activity, false)
      AND NOT EXISTS (
        SELECT 1 FROM review_reports rr
        WHERE rr.review_id = r.id AND coalesce(rr.status, 'pending') <> 'dismissed'
      )
      AND NOT EXISTS (
        SELECT 1 FROM content_reports cr
        WHERE cr.content_type = 'review' AND cr.content_id = r.id
          AND coalesce(cr.status, 'pending') <> 'dismissed'
      )
      AND (
        auth.uid() IS NULL OR NOT EXISTS (
          SELECT 1 FROM blocked_users b
          WHERE (b.blocker_id = auth.uid() AND b.blocked_id = r.user_id)
             OR (b.blocked_id = auth.uid() AND b.blocker_id = r.user_id)
        )
      )
  )
  SELECT c.id, c.user_id, c.media_id, c.media_type, c.title, c.poster_path, c.rating, c.body, c.body_en,
         c.created_at, c.username, c.display_name, c.avatar_url,
         coalesce(t.lecturas, 0), c.destacada
  FROM candidatas c
  LEFT JOIN resena_lecturas_total t ON t.review_id = c.id
  WHERE c.n_autor <= 2
  ORDER BY c.destacada DESC, c.created_at DESC, c.id DESC
  LIMIT least(greatest(coalesce(p_limite, 15), 1), 30);
$$;

-- ── Permisos ─────────────────────────────────────────────────────

REVOKE ALL ON FUNCTION public.ultimas_resenas(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ultimas_resenas(integer) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.registrar_lecturas(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lecturas_limpiar() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lecturas_de_la_semana(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.destacar_resena(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.titulos_con_resenas(text, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_lecturas(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.lecturas_limpiar() TO service_role;
GRANT EXECUTE ON FUNCTION public.lecturas_de_la_semana(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.destacar_resena(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.titulos_con_resenas(text, uuid, integer) TO service_role;

COMMIT;

-- Que PostgREST vea las tablas y relaciones nuevas en el momento.
NOTIFY pgrst, 'reload schema';

-- La limpieza de cada hora. Aparte de la transacción: no depende del deploy.
SELECT cron.unschedule('glynbox-lecturas') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'glynbox-lecturas');
SELECT cron.schedule('glynbox-lecturas', '8 * * * *', $cron$SELECT public.lecturas_limpiar()$cron$);
