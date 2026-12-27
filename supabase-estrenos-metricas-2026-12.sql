-- ================================================================
-- GLYNBOX — Métricas de /estrenos: bloque "Estrenos de la semana" de
-- /admin/metricas (`/api/admin/estrenos`)
-- Correr en: Supabase (proyecto de GLYNBOX). Seguro de correr más de una vez.
-- ================================================================
--
-- ANTES, solo y fuera de una transacción (sin CONCURRENTLY traba los INSERT
-- de /api/track):
--
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS analytics_events_estrenos_idx
--     ON public.analytics_events (created_at)
--     WHERE is_bot = false AND name = 'page_view' AND path LIKE '/estrenos%';

-- Visitas = page_view de personas, sin los aparatos del dueño. "Tocaron" =
-- `estrenos_app_click`, el botón "Bajar la app".
CREATE OR REPLACE FUNCTION public.admin_estrenos(p_dias INTEGER)
RETURNS JSONB
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH v AS (
    SELECT anon_id, path, props ->> 'ref' AS ref
      FROM analytics_events
     WHERE is_bot = false AND name = 'page_view' AND path LIKE '/estrenos%'
       AND created_at >= now() - make_interval(days => p_dias)
       AND props ->> 'propio' IS NULL
  ),
  c AS (
    SELECT anon_id, path
      FROM analytics_events
     WHERE is_bot = false AND name = 'estrenos_app_click'
       AND created_at >= now() - make_interval(days => p_dias)
       AND props ->> 'propio' IS NULL
  ),
  pv AS (SELECT path, count(*) AS visitas, count(DISTINCT anon_id) AS personas FROM v GROUP BY 1),
  pc AS (SELECT path, count(DISTINCT anon_id) AS tocaron FROM c GROUP BY 1)
  SELECT jsonb_build_object(
    'visitas',  (SELECT count(*) FROM v),
    'personas', (SELECT count(DISTINCT anon_id) FROM v),
    'google',   (SELECT count(*) FROM v WHERE ref ~ '(^|\.)google\.[a-z.]+$' OR ref = 'app:com.google.android.googlequicksearchbox'),
    'toques',   (SELECT count(*) FROM c),
    'tocaron',  (SELECT count(DISTINCT anon_id) FROM c),
    'paginas',  coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT pv.path, pv.visitas, pv.personas, coalesce(pc.tocaron, 0) AS tocaron
        FROM pv LEFT JOIN pc USING (path) ORDER BY pv.visitas DESC, pv.path LIMIT 15) x), '[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION public.admin_estrenos(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_estrenos(integer) TO service_role;

-- La limpieza nocturna: la definición de producción del 27/12/2026 más una
-- línea, para que las visitas a /estrenos duren 60 días y no 7.
CREATE OR REPLACE FUNCTION public.analytics_limpiar(p_dias_masivos integer DEFAULT 7, p_dias_resto integer DEFAULT 60, p_dias_bots integer DEFAULT 3)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
 SET statement_timeout TO '15min'
AS $function$
DECLARE
  tz CONSTANT text := 'America/Argentina/Buenos_Aires';
  hoy date := (now() AT TIME ZONE tz)::date;
  masivos_nombres CONSTANT text[] := ARRAY[
    'page_view', 'deslizar_accion', 'media_rated', 'ad_cargado', 'ad_visto', 'media_opened',
    'ads_estado', 'app_open', 'search_performed', 'watchlist_added',
    'que_veo_hoy_accion', 'que_veo_hoy_resultado', 'recomendaciones_regeneradas'
  ];
  dias_descargar CONSTANT int := 30;
  lote CONSTANT int := 20000;
  d   date;
  n   int;
  bots int := 0;
  masivos int := 0;
  resto int := 0;
BEGIN
  -- Con menos de 3 días se podría borrar algo antes de resumirlo.
  IF p_dias_bots < 3 OR p_dias_masivos < 3 OR p_dias_resto < dias_descargar THEN
    RAISE EXCEPTION 'analytics_limpiar: bots y masivos 3 días o más; el resto, % o más', dias_descargar;
  END IF;

  -- 1. Nada se borra sin resumir: los tres últimos días se rehacen siempre
  --    (el precálculo del panel sólo rehace ayer y hoy), y un día viejo que
  --    nunca se resumió (si el cron estuvo parado), también.
  PERFORM analytics_resumir(hoy - 3, hoy);
  FOR d IN
    SELECT g::date
      FROM generate_series(
             (SELECT (min(created_at) AT TIME ZONE tz)::date FROM analytics_events),
             hoy - 4, interval '1 day') g
     WHERE NOT EXISTS (SELECT 1 FROM analytics_dia_evento c WHERE c.dia = g::date)
  LOOP
    PERFORM analytics_resumir(d, d);
  END LOOP;

  -- 2. Bots.
  LOOP
    DELETE FROM analytics_events
     WHERE ctid IN (SELECT ctid FROM analytics_events
                     WHERE is_bot = true
                       AND created_at < now() - make_interval(days => p_dias_bots)
                     LIMIT lote);
    GET DIAGNOSTICS n = ROW_COUNT;
    bots := bots + n;
    EXIT WHEN n < lote;
  END LOOP;

  -- 3. Los masivos. Los de las sesiones de /descargar, a los 30 días. También
  --    el primer page_view de cada visita web (el que lleva 'ref', desde el
  --    17/11/2026): dice de dónde vino, y el bloque de origen del panel mira 30 días.
  LOOP
    DELETE FROM analytics_events
     WHERE ctid IN (SELECT e.ctid FROM analytics_events e
                     WHERE e.is_bot = false
                       AND e.name = ANY (masivos_nombres)
                       AND e.created_at < now() - make_interval(days => p_dias_masivos)
                       AND NOT (e.name = 'page_view' AND e.path IN ('/auth', '/onboarding/recomendaciones'))
                       AND NOT (e.name = 'page_view' AND e.path LIKE '/estrenos%')
                       AND (e.created_at < now() - make_interval(days => dias_descargar)
                            OR (NOT (e.name = 'page_view' AND e.props ? 'ref')
                                AND NOT EXISTS (SELECT 1 FROM analytics_events m
                                            WHERE m.session_id = e.session_id
                                              AND m.is_bot = false
                                              AND m.props->>'origen' = 'descargar')))
                     LIMIT lote);
    GET DIAGNOSTICS n = ROW_COUNT;
    masivos := masivos + n;
    EXIT WHEN n < lote;
  END LOOP;

  -- 4. Todo lo demás.
  LOOP
    DELETE FROM analytics_events
     WHERE ctid IN (SELECT ctid FROM analytics_events
                     WHERE is_bot = false
                       AND created_at < now() - make_interval(days => p_dias_resto)
                     LIMIT lote);
    GET DIAGNOSTICS n = ROW_COUNT;
    resto := resto + n;
    EXIT WHEN n < lote;
  END LOOP;

  RETURN jsonb_build_object('bots', bots, 'masivos', masivos, 'resto', resto);
END
$function$;

NOTIFY pgrst, 'reload schema';
