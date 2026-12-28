-- ════════════════════════════════════════════════════════════════════════════
-- GLYNBOX — Compartidos: sumar la app (28/12/2026)
-- Correr ENTERO en Supabase DESPUÉS de supabase-compartidos-2026-12-28.sql y
-- ANTES de publicar la web. Seguro de correr más de una vez.
-- ════════════════════════════════════════════════════════════════════════════
--
-- 1. Columna `plataforma` ('web' | 'mobile') en toques y visitas.
-- 2. compartidos_desde_eventos(días): pasa a `compartidos` lo que mandan las
--    versiones de la app hasta la 1.0.28, que sólo miden las historias
--    (`compartir_abierto`) y sin decir de qué título o lista. Corre cada hora
--    con el bloque del panel. El id es el del evento: no se repite nunca.
-- 3. Las tres funciones del archivo anterior, con la plataforma.
-- 4. Trae el historial que queda en analytics_events (60 días), también el de
--    la web de antes de que contara con `compartido`.
--
-- Todo en una transacción: si algo falla, no cambia nada.

BEGIN;

ALTER TABLE public.compartidos         ADD COLUMN IF NOT EXISTS plataforma text NOT NULL DEFAULT 'web';
ALTER TABLE public.compartidos_visitas ADD COLUMN IF NOT EXISTS plataforma text NOT NULL DEFAULT 'web';

CREATE OR REPLACE FUNCTION public.compartidos_desde_eventos(p_dias integer DEFAULT 2)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_filas integer;
BEGIN
  INSERT INTO compartidos AS c (id, creado_en, tipo, user_id, anon_id, session_id, redes, propio, plataforma)
  SELECT e.id, e.created_at,
         CASE WHEN e.name = 'wrapped_guardado' THEN 'wrapped'
              WHEN e.props->>'que' = 'top5' THEN 'top3' ELSE e.props->>'que' END,
         p.id, e.anon_id, e.session_id,
         CASE WHEN e.name = 'wrapped_guardado' THEN ARRAY['descarga']
              -- Eligió por dónde: el aviso llega aparte, sin decir qué app.
              ELSE coalesce((SELECT ARRAY[CASE WHEN h.props->>'metodo' = 'descarga' THEN 'descarga' ELSE 'menu' END]
                      FROM analytics_events h
                     WHERE h.is_bot = false AND h.name = 'compartir_hecho'
                       AND h.session_id = e.session_id AND h.props->>'que' = e.props->>'que'
                       AND h.created_at BETWEEN e.created_at AND e.created_at + interval '10 minutes'
                     ORDER BY h.created_at LIMIT 1), '{}') END,
         -- En `wrapped_guardado`, `propio` es "es mi Wrapped", no un aparato del dueño.
         e.name <> 'wrapped_guardado' AND e.props->>'propio' IS NOT NULL, e.platform
    FROM analytics_events e
    LEFT JOIN profiles p ON p.id = e.user_id
   WHERE e.is_bot = false
     AND e.created_at > now() - make_interval(days => p_dias)
     AND (e.name = 'wrapped_guardado' OR (e.name = 'compartir_abierto'
          AND e.props->>'que' IN ('calificacion', 'lista', 'top5', 'que_veo_hoy', 'guia', 'wrapped')))
     -- La web cuenta por su lado desde este deploy.
     AND (e.platform = 'mobile' OR e.created_at < timestamptz '2026-12-28 04:31+00')
  ON CONFLICT (id) DO UPDATE SET redes = excluded.redes
  WHERE c.redes IS DISTINCT FROM excluded.redes;
  GET DIAGNOSTICS v_filas = ROW_COUNT;
  RETURN v_filas;
END;
$$;
REVOKE ALL ON FUNCTION public.compartidos_desde_eventos(integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.compartidos_registrar(p_lote jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- El toque y la red que eligió pueden venir en el mismo lote: se juntan
  -- antes, porque un upsert no puede tocar dos veces la misma fila.
  INSERT INTO compartidos AS c (id, tipo, contenido, user_id, anon_id, session_id, redes, propio, plataforma)
  SELECT t.id, min(t.tipo), min(t.contenido), (array_agg(p.id) FILTER (WHERE p.id IS NOT NULL))[1],
         min(t.a), min(t.s),
         coalesce(array_agg(DISTINCT t.red) FILTER (WHERE t.red IS NOT NULL), '{}'),
         bool_or(coalesce(t.propio, false)), coalesce(min(t.plataforma), 'web')
    FROM jsonb_to_recordset(coalesce(p_lote->'toques', '[]'))
           AS t(id uuid, tipo text, contenido text, u uuid, a text, s text, red text, propio boolean, plataforma text)
    LEFT JOIN profiles p ON p.id = t.u
   GROUP BY t.id
   ORDER BY t.id
  ON CONFLICT (id) DO UPDATE SET
    redes   = (SELECT coalesce(array_agg(DISTINCT r), '{}') FROM unnest(c.redes || excluded.redes) r),
    user_id = coalesce(c.user_id, excluded.user_id)
  -- El id sólo lo conoce el navegador que lo inventó.
  WHERE c.anon_id = excluded.anon_id;

  -- Abrir el link propio no es una visita que trajo.
  INSERT INTO compartidos_visitas (session_id, ruta, red, de, anon_id, con_cuenta, propio, plataforma)
  SELECT DISTINCT ON (v.s, v.ruta) v.s, v.ruta, v.red, p.id, v.a, v.u IS NOT NULL, coalesce(v.propio, false), coalesce(v.plataforma, 'web')
    FROM jsonb_to_recordset(coalesce(p_lote->'visitas', '[]'))
           AS v(red text, de uuid, ruta text, u uuid, a text, s text, propio boolean, plataforma text)
    LEFT JOIN profiles p ON p.id = v.de
   WHERE v.de IS DISTINCT FROM v.u OR v.de IS NULL
   ORDER BY v.s, v.ruta
  ON CONFLICT DO NOTHING;

  -- La cuenta nueva se une con la visita por el navegador (anon_id): la
  -- primera de los últimos 7 días, prefiriendo una que diga de quién era. Que
  -- la cuenta sea nueva lo dice auth.users y no el navegador.
  INSERT INTO compartidos_registros (user_id, red, ruta, de, propio)
  SELECT DISTINCT ON (u.id) u.id, v.red, v.ruta, v.de, coalesce(x.propio, false) OR v.propio
    FROM jsonb_to_recordset(coalesce(p_lote->'altas', '[]')) AS x(u uuid, a text, propio boolean)
    JOIN auth.users u ON u.id = x.u AND u.created_at > now() - interval '7 days'
    JOIN profiles pr ON pr.id = u.id
    JOIN compartidos_visitas v ON v.anon_id = x.a
     AND NOT v.es_bot
     AND v.de IS DISTINCT FROM u.id
     AND v.creado_en BETWEEN u.created_at - interval '7 days' AND u.created_at
   ORDER BY u.id, (v.de IS NULL), v.creado_en
  ON CONFLICT DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.compartidos_marcar_bots()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Lo que mandan las versiones de la app hasta la 1.0.28.
  PERFORM compartidos_desde_eventos(2);

  UPDATE compartidos_visitas v SET es_bot = true
   WHERE NOT v.es_bot AND v.creado_en > now() - interval '1 day'
     AND EXISTS (SELECT 1 FROM analytics_events e
                  WHERE e.is_bot = true AND e.created_at > now() - interval '1 day'
                    AND e.session_id = v.session_id);
  UPDATE compartidos c SET es_bot = true
   WHERE NOT c.es_bot AND c.creado_en > now() - interval '1 day'
     AND EXISTS (SELECT 1 FROM analytics_events e
                  WHERE e.is_bot = true AND e.created_at > now() - interval '1 day'
                    AND e.session_id = c.session_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_compartidos()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH k AS (
    SELECT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS hoy,
           ((now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - 29)::timestamp
             AT TIME ZONE 'America/Argentina/Buenos_Aires' AS desde
  ),
  t AS (
    SELECT c.*, (c.creado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS dia
      FROM compartidos c, k WHERE c.creado_en >= k.desde AND NOT c.es_bot AND NOT c.propio
  ),
  v AS (
    SELECT c.*, (c.creado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS dia
      FROM compartidos_visitas c, k WHERE c.creado_en >= k.desde AND NOT c.es_bot AND NOT c.propio
  ),
  r AS (
    SELECT c.*, (c.creado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS dia
      FROM compartidos_registros c, k WHERE c.creado_en >= k.desde AND NOT c.propio
  ),
  td AS (SELECT dia, count(*) AS n, count(*) FILTER (WHERE plataforma = 'mobile') AS app FROM t GROUP BY 1),
  vd AS (SELECT dia, count(*) AS n FROM v GROUP BY 1),
  rd AS (SELECT dia, count(*) AS n FROM r GROUP BY 1),
  tr AS (SELECT x AS red, count(*) AS n FROM t, unnest(t.redes) x GROUP BY 1),
  vr AS (SELECT red, count(*) AS n FROM v GROUP BY 1),
  rr AS (SELECT red, count(*) AS n FROM r GROUP BY 1),
  top_r AS (SELECT de, count(*) AS n FROM compartidos_registros WHERE NOT propio AND de IS NOT NULL GROUP BY 1),
  top_v AS (SELECT de, count(*) AS n, count(DISTINCT anon_id) FILTER (WHERE NOT con_cuenta) AS personas
              FROM compartidos_visitas WHERE NOT es_bot AND NOT propio AND de IS NOT NULL GROUP BY 1)
  SELECT jsonb_build_object(
    'desde',    (SELECT min(creado_en) FROM compartidos),
    'toques',   (SELECT count(*) FROM t),
    'toquesApp',(SELECT count(*) FROM t WHERE plataforma = 'mobile'),
    'eligieron',(SELECT count(*) FROM t WHERE cardinality(redes) > 0),
    'personas', (SELECT count(DISTINCT coalesce(user_id::text, anon_id)) FROM t),
    'visitas',  (SELECT count(*) FROM v),
    'visitasApp', (SELECT count(*) FROM v WHERE plataforma = 'mobile'),
    'visitantes', (SELECT count(DISTINCT anon_id) FROM v),
    'registros',(SELECT count(*) FROM r),
    'dias', (SELECT jsonb_agg(jsonb_build_object('dia', g::date, 'toques', coalesce(td.n, 0),
                       'app', coalesce(td.app, 0), 'visitas', coalesce(vd.n, 0), 'registros', coalesce(rd.n, 0)) ORDER BY g)
               FROM k CROSS JOIN LATERAL generate_series(k.hoy - 29, k.hoy, interval '1 day') g
               LEFT JOIN td ON td.dia = g::date
               LEFT JOIN vd ON vd.dia = g::date
               LEFT JOIN rd ON rd.dia = g::date),
    'tipos', coalesce((SELECT jsonb_agg(jsonb_build_object('tipo', tipo, 'toques', n, 'app', app) ORDER BY n DESC, tipo)
               FROM (SELECT tipo, count(*) AS n, count(*) FILTER (WHERE plataforma = 'mobile') AS app FROM t GROUP BY 1) x), '[]'),
    'redes', coalesce((SELECT jsonb_agg(jsonb_build_object('red', red, 'toques', coalesce(tr.n, 0),
                       'visitas', coalesce(vr.n, 0), 'registros', coalesce(rr.n, 0))
                       ORDER BY coalesce(tr.n, 0) DESC, coalesce(vr.n, 0) DESC, red)
               FROM tr FULL JOIN vr USING (red) FULL JOIN rr USING (red)), '[]'),
    'top', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.registros DESC, x.personas DESC, x.visitas DESC, x.username)
               FROM (SELECT p.username, p.avatar_url, coalesce(top_r.n, 0) AS registros,
                            coalesce(top_v.personas, 0) AS personas, coalesce(top_v.n, 0) AS visitas
                       FROM top_v FULL JOIN top_r USING (de) JOIN profiles p ON p.id = de
                      WHERE coalesce(top_r.n, 0) > 0 OR coalesce(top_v.personas, 0) > 0
                      ORDER BY 3 DESC, 4 DESC, 5 DESC, 1 LIMIT 10) x), '[]')
  )
$$;

SELECT public.compartidos_desde_eventos(90);
SELECT public.admin_panel_precalcular('compartidos');

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Para revisar: cuántos quedaron de cada lado.
SELECT plataforma, count(*) AS toques, min(creado_en) AS desde FROM public.compartidos GROUP BY 1 ORDER BY 1;
