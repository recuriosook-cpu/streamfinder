-- ════════════════════════════════════════════════════════════════════════════
-- El panel sin cortes por tiempo — 2/1/2027
--
-- "Glynbox Premium" mostraba "canceling statement due to statement timeout": la
-- ruta bajaba los eventos en vivo, de a 1000, y con el disco ocupado pasaba los
-- 8 s de la service role. Además glynbox-panel-rapido falló 12 de 96 veces en 4
-- días: una sola corrida para todo, con 2 minutos de tope, y el corte deshace
-- también los resúmenes de eventos (analytics_resumir).
--
--   1. Índices para Premium y para las sesiones de /descargar.
--   2. analytics_resumir: las sesiones se buscan por su índice (54 s → ~2 s).
--   3. Funciones nuevas: Premium, aviso de la app, altas de /descargar y
--      Potion en /descargar.
--   4. admin_panel_precalcular: 'rapido' partido en grupos, cada uno con sus 2
--      minutos, y los bloques que iban en vivo.
--   5. Un cron por grupo, cada hora.
--
-- No borra datos y se puede repetir. Los dos CREATE INDEX CONCURRENTLY van de a
-- uno y fuera de una transacción (no en el mismo pedido que el resto).
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Índices ──

CREATE INDEX CONCURRENTLY IF NOT EXISTS analytics_events_premium_idx
  ON public.analytics_events (name, created_at) INCLUDE (user_id, anon_id, props)
  WHERE is_bot = false
    AND name IN ('premium_card_view', 'premium_screen_open', 'premium_notify_me', 'premium_dismiss');

CREATE INDEX CONCURRENTLY IF NOT EXISTS analytics_events_descargar_sesion_idx
  ON public.analytics_events (session_id)
  WHERE is_bot = false AND (props->>'origen') = 'descargar';

-- ── 2. Resúmenes de eventos ──

CREATE OR REPLACE FUNCTION public.analytics_resumir(p_desde date, p_hasta date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  tz CONSTANT text := 'America/Argentina/Buenos_Aires';
  t0 timestamptz := p_desde::timestamp AT TIME ZONE tz;
  t1 timestamptz := (p_hasta + 1)::timestamp AT TIME ZONE tz;
BEGIN
  -- Días por instalación.
  DELETE FROM analytics_dia_instalacion WHERE dia BETWEEN p_desde AND p_hasta;

  WITH ev AS (
    SELECT (e.created_at AT TIME ZONE tz)::date AS dia,
           e.anon_id, e.platform, e.user_id, e.created_at, e.name, e.props,
           extract(hour FROM e.created_at AT TIME ZONE tz)::int AS hora
      FROM analytics_events e
     WHERE e.is_bot = false
       AND e.created_at >= t0 AND e.created_at < t1
  ),
  base AS (
    SELECT dia, anon_id, platform,
           coalesce(array_agg(DISTINCT user_id) FILTER (WHERE user_id IS NOT NULL), '{}') AS usuarios,
           (array_agg(user_id ORDER BY created_at DESC) FILTER (WHERE user_id IS NOT NULL))[1] AS ultimo_usuario,
           (array_agg(coalesce(props->>'os', props->>'plataforma') ORDER BY created_at DESC)
              FILTER (WHERE coalesce(props->>'os', props->>'plataforma') IN ('android', 'ios')))[1] AS sistema,
           (array_agg(props->>'os' ORDER BY created_at DESC)
              FILTER (WHERE props->>'os' IN ('android', 'ios')))[1] AS os,
           (array_agg(props->>'idioma' ORDER BY created_at DESC)
              FILTER (WHERE name IN ('app_open', 'idioma_cambiado') AND props->>'idioma' IN ('es', 'en', 'pt')))[1] AS idioma,
           -- Nuevo: computadora o celular, sólo en la web.
           (array_agg(props->>'aparato' ORDER BY created_at DESC)
              FILTER (WHERE platform = 'web' AND props->>'aparato' IN ('computadora', 'celular')))[1] AS aparato,
           count(*)::int AS eventos,
           min(created_at) AS primer_evento,
           max(created_at) AS ultimo_evento
      FROM ev
     GROUP BY dia, anon_id, platform
  ),
  horas AS (
    SELECT dia, anon_id, platform, jsonb_object_agg(hora::text, n) AS eventos_hora
      FROM (SELECT dia, anon_id, platform, hora, count(*) AS n
              FROM ev
             WHERE name NOT IN ('ad_cargado', 'ad_visto', 'ads_estado')
             GROUP BY 1, 2, 3, 4) h
     GROUP BY dia, anon_id, platform
  ),
  claves AS (
    SELECT dia, anon_id, platform, jsonb_object_agg(clave, n) AS contadores
      FROM (SELECT dia, anon_id, platform,
                   CASE name
                     WHEN 'deslizar_accion'  THEN 'deslizar_accion:'  || coalesce(props->>'accion', '')
                     WHEN 'deslizar_abierto' THEN 'deslizar_abierto:' || coalesce(props->>'origen', 'desconocido')
                     ELSE name
                   END AS clave,
                   count(*) AS n
              FROM ev
             WHERE name IN ('deslizar_accion', 'deslizar_abierto', 'deslizar_deshacer', 'app_open')
             GROUP BY 1, 2, 3, 4) k
     GROUP BY dia, anon_id, platform
  )
  INSERT INTO analytics_dia_instalacion
    (dia, anon_id, platform, usuarios, ultimo_usuario, sistema, os, idioma, aparato,
     eventos, primer_evento, ultimo_evento, eventos_hora, contadores)
  SELECT b.dia, b.anon_id, b.platform, b.usuarios, b.ultimo_usuario, b.sistema, b.os, b.idioma, b.aparato,
         b.eventos, b.primer_evento, b.ultimo_evento,
         coalesce(h.eventos_hora, '{}'), coalesce(c.contadores, '{}')
    FROM base b
    LEFT JOIN horas  h USING (dia, anon_id, platform)
    LEFT JOIN claves c USING (dia, anon_id, platform);

  -- Sesiones que resultaron ser de bots. La sesión se guarda en los minutos
  -- entre que llegan los eventos y algo los marca como bot (el cron de ráfagas
  -- de las :05, un UPDATE a mano); el INSERT de abajo sólo suma, así que sin
  -- esto la sesión queda contada para siempre, sin aparato y con 0 s.
  -- Se borra la que tiene algún evento bot en el rango y ninguno humano.
  DELETE FROM analytics_sesion s
   USING (SELECT DISTINCT b.session_id FROM analytics_events b
           WHERE b.is_bot = true AND b.created_at >= t0 AND b.created_at < t1) bot
   WHERE s.session_id = bot.session_id
     AND NOT EXISTS (SELECT 1 FROM analytics_events h
                      WHERE h.is_bot = false AND h.session_id = s.session_id);

  -- Sesiones con algún evento en el rango, contadas con todos sus eventos. El
  -- LATERAL busca cada sesión por su índice: con IN (...) adentro del INSERT,
  -- Postgres elegía recorrer el índice entero (54 s de los 61 de esta función).
  INSERT INTO analytics_sesion (session_id, anon_id, user_id, platform, eventos, paginas, inicio, fin)
  WITH s AS MATERIALIZED (
    SELECT DISTINCT x.session_id FROM analytics_events x
     WHERE x.is_bot = false AND x.created_at >= t0 AND x.created_at < t1
  )
  SELECT s.session_id, g.anon_id, g.user_id, g.platform, g.eventos, g.paginas, g.inicio, g.fin
    FROM s CROSS JOIN LATERAL (
      SELECT (array_agg(e.anon_id  ORDER BY e.created_at DESC))[1] AS anon_id,
             (array_agg(e.user_id  ORDER BY e.created_at DESC) FILTER (WHERE e.user_id IS NOT NULL))[1] AS user_id,
             (array_agg(e.platform ORDER BY e.created_at DESC))[1] AS platform,
             count(*) AS eventos,
             count(*) FILTER (WHERE e.name = 'page_view') AS paginas,
             min(e.created_at) AS inicio,
             max(e.created_at) AS fin
        FROM analytics_events e
       WHERE e.is_bot = false AND e.session_id = s.session_id
    ) g
  ON CONFLICT (session_id) DO UPDATE SET
    anon_id  = EXCLUDED.anon_id,
    user_id  = coalesce(EXCLUDED.user_id, analytics_sesion.user_id),
    platform = EXCLUDED.platform,
    eventos  = greatest(EXCLUDED.eventos, analytics_sesion.eventos),
    paginas  = greatest(EXCLUDED.paginas, analytics_sesion.paginas),
    inicio   = least(EXCLUDED.inicio, analytics_sesion.inicio),
    fin      = greatest(EXCLUDED.fin, analytics_sesion.fin);

  -- Por día y evento, bots incluidos.
  DELETE FROM analytics_dia_evento WHERE dia BETWEEN p_desde AND p_hasta;

  INSERT INTO analytics_dia_evento (dia, name, platform, is_bot, detalle, eventos, personas)
  SELECT (e.created_at AT TIME ZONE tz)::date, e.name, e.platform, e.is_bot,
         CASE WHEN e.name = 'ad_cargado'
              THEN coalesce(e.props->>'ubicacion', '') || '|' || coalesce(e.props->>'plataforma', '')
              WHEN e.name = 'ad_visto'
              THEN coalesce(e.props->>'ubicacion', '') || '|' || coalesce(e.props->>'plataforma', '')
                   || '|' || coalesce(e.props->>'reusado', '')
              ELSE '' END,
         count(*), count(DISTINCT e.anon_id)
    -- En dos partes para que cada una vaya por su índice parcial.
    FROM (SELECT * FROM analytics_events
           WHERE is_bot = false AND created_at >= t0 AND created_at < t1
          UNION ALL
          SELECT * FROM analytics_events
           WHERE is_bot = true AND created_at >= t0 AND created_at < t1) e
   GROUP BY 1, 2, 3, 4, 5;
END
$function$;

-- ── 3. Funciones nuevas ──

CREATE OR REPLACE FUNCTION public.admin_premium()
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  WITH e AS MATERIALIZED (
    SELECT name, coalesce(user_id::text, anon_id) AS quien, created_at, props
      FROM analytics_events
     WHERE is_bot = false
       AND name IN ('premium_card_view', 'premium_screen_open', 'premium_notify_me', 'premium_dismiss')
       AND created_at >= timestamptz '2026-12-14 00:00:00-03'
  ),
  -- El primer "Avisame" de cada persona: si reinstala puede repetirlo.
  a AS (
    SELECT DISTINCT ON (quien) quien,
           coalesce(props->>'region', '') AS region,
           coalesce(props->>'plataforma', '') AS plataforma,
           coalesce(nullif(props->>'pais', ''), '—') AS pais
      FROM e WHERE name = 'premium_notify_me'
     ORDER BY quien, created_at
  )
  SELECT jsonb_build_object(
    'desde', '2026-12-14T00:00:00-03:00',
    'vieronTarjeta',    (SELECT count(DISTINCT quien) FROM e WHERE name = 'premium_card_view'),
    'abrieronPantalla', (SELECT count(DISTINCT quien) FROM e WHERE name = 'premium_screen_open'),
    'avisame',          (SELECT count(*) FROM a),
    'ahoraNo',          (SELECT count(DISTINCT quien) FROM e WHERE name = 'premium_dismiss' AND props->>'via' = 'ahora_no'),
    'atras',            (SELECT count(DISTINCT quien) FROM e WHERE name = 'premium_dismiss' AND props->>'via' IS DISTINCT FROM 'ahora_no'),
    'porRegion', (SELECT jsonb_build_object(
        'latam', count(*) FILTER (WHERE region = 'latam'),
        'resto', count(*) FILTER (WHERE region <> 'latam')) FROM a),
    'porAparato', (SELECT jsonb_build_object(
        'ios',     count(*) FILTER (WHERE plataforma = 'ios'),
        'android', count(*) FILTER (WHERE plataforma = 'android'),
        'otro',    count(*) FILTER (WHERE plataforma NOT IN ('ios', 'android'))) FROM a),
    'porPais', coalesce((SELECT jsonb_agg(jsonb_build_object('pais', pais, 'personas', n) ORDER BY n DESC, pais)
        FROM (SELECT pais, count(*) AS n FROM a GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10) x), '[]')
  );
$function$;

-- Los conteos del aviso con las fechas de la ventana adentro (días de
-- Argentina; los descartes existen desde el 17/11/2026 13:08 UTC).
CREATE OR REPLACE FUNCTION public.admin_aviso_app(p_dias integer)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  SELECT admin_aviso_app_conteos(d.desde, greatest(d.desde, timestamptz '2026-11-17 13:08:00+00'))
         || jsonb_build_object('desdeDescartes', greatest(d.desde, timestamptz '2026-11-17 13:08:00+00'))
    FROM (SELECT ((now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - (p_dias - 1))::timestamp
                 AT TIME ZONE 'America/Argentina/Buenos_Aires' AS desde) d;
$function$;

-- Altas atribuidas a /descargar: usuarios distintos, por el aparato con el que
-- vieron la landing (el de su primer registro en la ventana).
CREATE OR REPLACE FUNCTION public.admin_descargar_registros(p_dias integer)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  WITH a AS (
    SELECT DISTINCT ON (coalesce(user_id::text, anon_id))
           coalesce(props->>'origen_dispositivo', 'desconocido') AS aparato
      FROM analytics_events
     WHERE is_bot = false AND name = 'signup_completed'
       AND props->>'origen_registro' = 'descargar'
       AND created_at >= now() - make_interval(days => p_dias)
     ORDER BY coalesce(user_id::text, anon_id), created_at
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM a),
    'porDispositivo', coalesce((SELECT jsonb_object_agg(aparato, n)
                                  FROM (SELECT aparato, count(*) AS n FROM a GROUP BY 1) x), '{}'));
$function$;

-- Los toques de Potion en /descargar y, de cada navegador que tocó, lo que hace
-- falta para descartarlo. El criterio sigue en lib/potion-descargar.ts.
CREATE OR REPLACE FUNCTION public.admin_potion_descargar()
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  WITH f AS MATERIALIZED (
    SELECT created_at, user_id, anon_id, country, props
      FROM analytics_events
     WHERE is_bot = false AND name = 'descargar_potion_clicked'
       AND created_at >= now() - interval '31 days'
  ),
  dueno AS (SELECT id FROM profiles WHERE username = 'Ferlageok'),
  n AS (
    SELECT e.anon_id, min(e.created_at) AS desde, max(e.created_at) AS hasta,
           bool_or(coalesce(e.path LIKE '/admin%', false)
                   OR coalesce(e.user_id = (SELECT id FROM dueno), false)) AS admin,
           bool_or(coalesce(e.props->'propio' = 'true'::jsonb, false)) AS propio
      FROM analytics_events e
     WHERE e.anon_id IN (SELECT anon_id FROM f)
     GROUP BY e.anon_id
  )
  SELECT jsonb_build_object(
    'filas', coalesce((SELECT jsonb_agg(to_jsonb(f) ORDER BY f.created_at) FROM f), '[]'),
    'navegadores', coalesce((SELECT jsonb_agg(to_jsonb(n)) FROM n), '[]'));
$function$;

REVOKE ALL ON FUNCTION public.admin_premium() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_aviso_app(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_descargar_registros(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_potion_descargar() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_premium() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_aviso_app(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_descargar_registros(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_potion_descargar() TO service_role;

-- ── 4. El precálculo, por grupos ──

CREATE OR REPLACE FUNCTION public.admin_panel_precalcular(p_grupo text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  c        record;
  inicio   timestamptz;
  resultado jsonb;
  hoy      date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
BEGIN
  -- 0. Los resúmenes de eventos de ayer y hoy (supabase-eventos-resumen-2026-10.sql).
  IF p_grupo = 'resumen' THEN
    BEGIN
      PERFORM public.analytics_resumir(hoy - 1, hoy);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'admin_panel_precalcular analytics_resumir: %', SQLERRM;
    END;
  END IF;

  -- 0b. Lo compartido por visitas que después resultaron ser bots.
  IF p_grupo = 'compartidos' THEN
    BEGIN
      PERFORM public.compartidos_marcar_bots();
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'admin_panel_precalcular compartidos_marcar_bots: %', SQLERRM;
    END;
  END IF;

  FOR c IN
    SELECT * FROM (VALUES
      ('rapido', 'admin_resumen_actividad',
         'SELECT to_jsonb(x) FROM public.admin_resumen_actividad x'),
      ('rapido', 'admin_app_uso',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.admin_app_uso() x'),
      ('rapido', 'admin_actividad_por_hora:30',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.admin_actividad_por_hora(30) x'),
      -- La landing /descargar, desde el 23/10: con el tráfico de ese día se
      -- cortaba por tiempo y el panel lo mostraba como "ninguna sesión". Las
      -- ventanas son las de lib/metricas-ventanas.ts.
      ('descargar', 'analytics_descargar_resumen:7',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_resumen(7) x'),
      ('descargar', 'analytics_descargar_resumen:30',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_resumen(30) x'),
      ('descargar', 'analytics_descargar_dispositivos:7',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_dispositivos(7) x'),
      ('descargar', 'analytics_descargar_dispositivos:30',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_dispositivos(30) x'),
      -- "Medición de la app" e "Idioma de la app", desde el 27/10.
      ('app_medicion', 'admin_app_medicion',
         'SELECT public.admin_app_medicion()'),
      ('rapido', 'admin_idioma_app',
         'SELECT public.admin_idioma_app()'),
      -- Desde el 29/11 (supabase-panel-rapido-2026-11.sql): los top de
      -- siempre de Métricas y la prueba de mail.
      ('contenido', 'admin_contenido_historico',
         'SELECT public.admin_contenido_historico()'),
      ('rapido', 'mail_prueba_resultado:mail-1',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.mail_prueba_resultado(''mail-1'') x'),
      -- Desde el 22/12, de dónde vienen las visitas va en su propia corrida
      -- (~7 s): dentro de 'rapido' se perdía cada vez que el grupo entero
      -- pasaba los 2 minutos.
      ('origen', 'analytics_origen_visitas:7',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_origen_visitas(7) x'),
      ('origen', 'analytics_origen_visitas:30',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_origen_visitas(30) x'),
      -- La retención, en tres corridas de menos de un minuto cada una (antes
      -- una sola de ~120 s, justo en el tope).
      ('retencion', 'retencion_cohortes:12',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_cohortes(12) x'),
      ('retencion', 'retencion_por_dia:14',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_por_dia(14) x'),
      ('retencion', 'retencion_app_instalaciones_v2:12',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_app_instalaciones_v2(12) x'),
      ('retencion', 'retencion_sesiones_primera_semana:90',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_sesiones_primera_semana(90) x'),
      ('retencion', 'analytics_medicion',
         'SELECT to_jsonb(x) FROM public.analytics_medicion x'),
      ('retencion_embudo', 'retencion_embudo_registro_v2:90',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_embudo_registro_v2(90) x'),
      ('retencion_comportamiento', 'retencion_comportamiento:90',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_comportamiento(90) x'),
      -- Desde el 28/12 (supabase-compartidos-2026-12-28.sql).
      ('compartidos', 'admin_compartidos',
         'SELECT public.admin_compartidos()'),
      -- Desde el 2/1/2027 (supabase-panel-sin-cortes-2027-01.sql).
      ('premium', 'admin_premium',
         'SELECT public.admin_premium()'),
      ('captacion', 'admin_estrenos:7',
         'SELECT public.admin_estrenos(7)'),
      ('captacion', 'admin_estrenos:30',
         'SELECT public.admin_estrenos(30)'),
      ('captacion', 'admin_aviso_app:7',
         'SELECT public.admin_aviso_app(7)'),
      ('captacion', 'admin_aviso_app:30',
         'SELECT public.admin_aviso_app(30)'),
      ('captacion', 'admin_potion_descargar',
         'SELECT public.admin_potion_descargar()'),
      ('descargar', 'admin_descargar_registros:7',
         'SELECT public.admin_descargar_registros(7)'),
      ('descargar', 'admin_descargar_registros:30',
         'SELECT public.admin_descargar_registros(30)'),
      -- El Resumen los pide en vivo; esto es el respaldo si se cortan.
      ('rapido', 'admin_overview_conteos',
         'SELECT public.admin_overview_conteos()'),
      ('rapido', 'admin_contenido_semana',
         'SELECT public.admin_contenido_semana()')
    ) AS v(grupo, clave, consulta)
    WHERE v.grupo = p_grupo
       -- 'lento' es el grupo de antes: toda la retención junta, para a mano.
       OR (p_grupo = 'lento' AND v.grupo LIKE 'retencion%')
  LOOP
    BEGIN
      inicio := clock_timestamp();
      EXECUTE c.consulta INTO resultado;
      IF resultado IS NOT NULL THEN
        INSERT INTO public.admin_panel_precalculado (clave, datos, calculado_en, milisegundos)
        VALUES (c.clave, resultado, clock_timestamp(),
                (extract(epoch FROM clock_timestamp() - inicio) * 1000)::int)
        ON CONFLICT (clave) DO UPDATE
          SET datos = EXCLUDED.datos,
              calculado_en = EXCLUDED.calculado_en,
              milisegundos = EXCLUDED.milisegundos;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'admin_panel_precalcular %: %', c.clave, SQLERRM;
    END;
  END LOOP;
END
$function$;

-- ── 5. Crons ──

SELECT cron.schedule('glynbox-eventos-resumir',     '7 * * * *',  $$SELECT public.admin_panel_precalcular('resumen')$$);
SELECT cron.schedule('glynbox-panel-rapido',        '10 * * * *', $$SELECT public.admin_panel_precalcular('rapido')$$);
SELECT cron.schedule('glynbox-panel-premium',       '19 * * * *', $$SELECT public.admin_panel_precalcular('premium')$$);
SELECT cron.schedule('glynbox-panel-captacion',     '21 * * * *', $$SELECT public.admin_panel_precalcular('captacion')$$);
SELECT cron.schedule('glynbox-panel-app-medicion',  '33 * * * *', $$SELECT public.admin_panel_precalcular('app_medicion')$$);
SELECT cron.schedule('glynbox-panel-descargar',     '38 * * * *', $$SELECT public.admin_panel_precalcular('descargar')$$);
SELECT cron.schedule('glynbox-panel-contenido',     '47 * * * *', $$SELECT public.admin_panel_precalcular('contenido')$$);
