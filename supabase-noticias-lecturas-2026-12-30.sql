-- ════════════════════════════════════════════════════════════════════════════
-- GLYNBOX — Lecturas de las noticias, para /admin/noticias. 30/12/2026.
-- Correr ANTES de publicar la web que lo usa. Se puede correr más de una vez.
--
-- Una lectura por persona, por noticia, cada 24 horas. La persona es el usuario
-- o, sin sesión, md5 del id del navegador o de la instalación de la app.
--
--   noticia_lecturas        cuándo se contó por última vez a cada persona. Se
--                           borra a los 2 días: sólo sirve para no repetir.
--   noticia_lecturas_total  el número del panel, web y app por separado.
--
-- Las anota /api/track con el `page_view` de /noticias/{slug} que la web y la
-- app ya mandaban; ahí se descartan los robots y los aparatos del dueño.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE TABLE IF NOT EXISTS public.noticia_lecturas (
  noticia_id uuid        NOT NULL REFERENCES public.noticias(id) ON DELETE CASCADE,
  persona    uuid        NOT NULL,
  plataforma text        NOT NULL CHECK (plataforma IN ('web', 'app')),
  contada_en timestamptz NOT NULL,
  PRIMARY KEY (noticia_id, persona)
);
ALTER TABLE public.noticia_lecturas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.noticia_lecturas FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.noticia_lecturas TO service_role;

CREATE TABLE IF NOT EXISTS public.noticia_lecturas_total (
  noticia_id uuid    PRIMARY KEY REFERENCES public.noticias(id) ON DELETE CASCADE,
  web        integer NOT NULL DEFAULT 0,
  app        integer NOT NULL DEFAULT 0
);
ALTER TABLE public.noticia_lecturas_total ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.noticia_lecturas_total FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.noticia_lecturas_total TO service_role;

-- Anota un lote: [{ "n": slug, "u": usuario o null, "a": id de instalación,
-- "p": "web" | "app", "t": cuándo (opcional, ahora) }]. Devuelve cuántas contaron.
CREATE OR REPLACE FUNCTION public.noticias_registrar_lecturas(p_lote jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  x        record;
  -- Las dos cuentas del dueño: no cuentan.
  v_propias uuid[] := ARRAY(SELECT id FROM profiles WHERE username IN ('Ferlageok', 'fd_lage'));
  v_nuevas integer := 0;
BEGIN
  FOR x IN
    SELECT n.id AS noticia_id, e.usuario, e.anonimo, e.plataforma, e.cuando
    FROM (
      SELECT i->>'n' AS slug, (i->>'u')::uuid AS usuario, md5(i->>'a')::uuid AS anonimo,
             i->>'p' AS plataforma, coalesce((i->>'t')::timestamptz, now()) AS cuando
      FROM jsonb_array_elements(p_lote) i
      WHERE i->>'a' IS NOT NULL
    ) e
    JOIN noticias n ON n.slug = e.slug AND n.estado = 'publicada' AND n.publicada_en <= now()
    WHERE e.usuario IS NULL OR e.usuario <> ALL (v_propias)
    ORDER BY n.id, e.cuando
  LOOP
    -- La leyó sin sesión y después entró a su cuenta: es la misma persona.
    CONTINUE WHEN x.usuario IS NOT NULL AND EXISTS (
      SELECT 1 FROM noticia_lecturas l
      WHERE l.noticia_id = x.noticia_id AND l.persona = x.anonimo AND l.contada_en > x.cuando - interval '24 hours'
    );

    INSERT INTO noticia_lecturas AS l (noticia_id, persona, plataforma, contada_en)
    VALUES (x.noticia_id, coalesce(x.usuario, x.anonimo), x.plataforma, x.cuando)
    ON CONFLICT (noticia_id, persona) DO UPDATE
      SET contada_en = excluded.contada_en, plataforma = excluded.plataforma
      WHERE l.contada_en <= excluded.contada_en - interval '24 hours';
    CONTINUE WHEN NOT FOUND;

    INSERT INTO noticia_lecturas_total AS t (noticia_id, web, app)
    VALUES (x.noticia_id, (x.plataforma = 'web')::integer, (x.plataforma = 'app')::integer)
    ON CONFLICT (noticia_id) DO UPDATE SET web = t.web + excluded.web, app = t.app + excluded.app;
    v_nuevas := v_nuevas + 1;
  END LOOP;
  RETURN v_nuevas;
END;
$$;

-- Cada hora, después de `glynbox-eventos-rafagas` (:05): resta las de las
-- visitas que recién ahora se marcaron como robot, y borra lo que ya no sirve.
CREATE OR REPLACE FUNCTION public.noticias_lecturas_limpiar()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_sacadas integer := 0;
BEGIN
  DELETE FROM noticia_lecturas WHERE contada_en < now() - interval '2 days';
  -- Sin lecturas recientes no hay nada que restar: no se tocan los eventos.
  IF NOT EXISTS (SELECT 1 FROM noticia_lecturas WHERE contada_en > now() - interval '5 hours') THEN
    RETURN 0;
  END IF;

  WITH bots AS (
    SELECT DISTINCT md5(anon_id)::uuid AS persona
    FROM analytics_events
    WHERE is_bot = true AND user_id IS NULL
      AND created_at > now() - interval '5 hours'
  ),
  fuera AS (
    DELETE FROM noticia_lecturas l
    USING bots b
    WHERE l.persona = b.persona AND l.contada_en > now() - interval '5 hours'
    RETURNING l.noticia_id, l.plataforma
  ),
  resta AS (
    UPDATE noticia_lecturas_total t
    SET web = greatest(0, t.web - f.web), app = greatest(0, t.app - f.app)
    FROM (
      SELECT noticia_id, count(*) FILTER (WHERE plataforma = 'web')::integer AS web,
             count(*) FILTER (WHERE plataforma = 'app')::integer AS app
      FROM fuera GROUP BY noticia_id
    ) f
    WHERE t.noticia_id = f.noticia_id
  )
  SELECT count(*) INTO v_sacadas FROM fuera;
  RETURN v_sacadas;
END;
$$;

REVOKE ALL ON FUNCTION public.noticias_registrar_lecturas(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.noticias_lecturas_limpiar() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.noticias_registrar_lecturas(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.noticias_lecturas_limpiar() TO service_role;

-- Las visitas que ya estaban registradas antes de esto. Sólo la primera vez.
SELECT public.noticias_registrar_lecturas(coalesce(jsonb_agg(jsonb_build_object(
  'n', substr(path, length('/noticias/') + 1), 'u', user_id, 'a', anon_id,
  'p', CASE platform WHEN 'mobile' THEN 'app' ELSE 'web' END, 't', created_at)), '[]'::jsonb))
FROM analytics_events
WHERE name = 'page_view' AND path LIKE '/noticias/%' AND is_bot = false
  AND props->>'propio' IS DISTINCT FROM 'true'
  AND NOT EXISTS (SELECT 1 FROM public.noticia_lecturas_total);

COMMIT;

NOTIFY pgrst, 'reload schema';

SELECT cron.unschedule('glynbox-noticias-lecturas') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'glynbox-noticias-lecturas');
SELECT cron.schedule('glynbox-noticias-lecturas', '9 * * * *', $cron$SELECT public.noticias_lecturas_limpiar()$cron$);
