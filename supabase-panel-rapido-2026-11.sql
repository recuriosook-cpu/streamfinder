-- ════════════════════════════════════════════════════════════════════════════
-- El panel de admin en menos de 5 segundos — 29/11/2026
--
-- Resumen y Métricas tardaban de 20 a 50 s. Medido el 29/11 en los logs de
-- Vercel: /api/admin/contenido 38–47 s, overview 2,4–5 s, origen-visitas
-- 8,7 s (y se cortaba por tiempo), descargar 4,2–4,8 s, aviso-app y
-- mail-prueba ~2,5 s. Métricas además esperaba a overview y contenido antes
-- de pedir los paneles: ~49 s en total.
--
-- La causa principal: contenido bajaba `ratings` entera (213.539 filas) en 214
-- pedidos seguidos de 1000 con OFFSET; la tanda del 200.000 sola le costaba
-- 2 s a la base. Lo mismo con watchlist, profiles y favorites, y overview con
-- auth.users (14 páginas) y profiles (14 tandas).
--
-- Lo que hace este archivo:
--   1. admin_contenido_historico(): los top de siempre (Métricas), agregados
--      en la base. Va al precálculo 'rapido' (~1,7 s una vez por hora).
--   2. admin_contenido_semana(): totales y últimos 7 días (Resumen), en vivo.
--   3. admin_overview_conteos(): registros por mes, onboarding, plataformas y
--      países, contados en la base en vez de bajar las tablas. En vivo.
--   4. origen-visitas (7 y 30 días) y mail-prueba al precálculo 'rapido'.
--   5. admin_aviso_app_conteos(): los 14 conteos del aviso en una pasada.
--   6. Índices: los 7 días de ratings/watchlist, las altas de /descargar y
--      el primer page_view de cada visita (origen-visitas).
--
-- Los índices van con CONCURRENTLY: correr cada CREATE INDEX solo (el SQL
-- Editor mete el archivo entero en una transacción y ahí CONCURRENTLY falla;
-- un CREATE INDEX normal traba los INSERT de /api/track mientras dura).
-- Todo lo demás se puede correr junto y más de una vez. No toca datos.
-- ════════════════════════════════════════════════════════════════════════════


-- ── 6. Índices (cada uno solo) ─────────────────────────────────────────────

-- Los últimos 7 días de calificaciones y "Ver después" (admin_contenido_semana).
CREATE INDEX CONCURRENTLY IF NOT EXISTS ratings_rated_at_idx ON public.ratings (rated_at);
CREATE INDEX CONCURRENTLY IF NOT EXISTS watchlist_added_at_idx ON public.watchlist (added_at);

-- Las altas que vinieron de /descargar: antes filtraba ~10.000 signup_completed
-- por la prop, 1,5 s.
CREATE INDEX CONCURRENTLY IF NOT EXISTS analytics_events_signup_origen_idx
  ON public.analytics_events ((props->>'origen_registro'), created_at)
  WHERE name = 'signup_completed' AND is_bot = false;

-- El primer page_view de cada visita web, el que trae de dónde vino
-- (analytics_origen_visitas): ~1.000 por día, entre ~500.000 eventos.
CREATE INDEX CONCURRENTLY IF NOT EXISTS analytics_events_entrada_web_idx
  ON public.analytics_events (created_at)
  WHERE is_bot = false AND name = 'page_view' AND platform = 'web' AND props ? 'ref';


-- ── 1. Los top de siempre (Métricas) ───────────────────────────────────────
-- Mismo resultado que el cálculo que hacía la ruta en JavaScript:
--   · el título y el póster de cada título son los de su fila con menor id
--     (la primera que veía, leyendo en orden de id);
--   · los empates se ordenan por ese mismo id (el sort de JS es estable);
--   · usuarios: sólo perfiles existentes con algo guardado, empates por id.

CREATE OR REPLACE FUNCTION public.admin_contenido_historico()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH r AS (
    SELECT media_id, media_type, count(*) AS n,
           (array_agg(id ORDER BY id))[1] AS primero,
           (array_agg(title ORDER BY id))[1] AS title,
           (array_agg(poster_path ORDER BY id))[1] AS poster_path
      FROM ratings GROUP BY media_id, media_type
     ORDER BY n DESC, primero LIMIT 20
  ),
  w AS (
    SELECT media_id, media_type, count(*) AS n,
           (array_agg(id ORDER BY id))[1] AS primero,
           (array_agg(title ORDER BY id))[1] AS title,
           (array_agg(poster_path ORDER BY id))[1] AS poster_path
      FROM watchlist GROUP BY media_id, media_type
     ORDER BY n DESC, primero LIMIT 20
  ),
  por_usuario AS (
    SELECT user_id,
           sum(rv) AS resenas, sum(li) AS listas, sum(ra) AS calificaciones,
           sum(wl) AS ver_despues, sum(fa) AS favoritos
      FROM (
        SELECT user_id, count(*) AS rv, 0 AS li, 0 AS ra, 0 AS wl, 0 AS fa FROM reviews GROUP BY 1
        UNION ALL SELECT user_id, 0, count(*), 0, 0, 0 FROM lists GROUP BY 1
        UNION ALL SELECT user_id, 0, 0, count(*), 0, 0 FROM ratings GROUP BY 1
        UNION ALL SELECT user_id, 0, 0, 0, count(*), 0 FROM watchlist GROUP BY 1
        UNION ALL SELECT user_id, 0, 0, 0, 0, count(*) FROM favorites GROUP BY 1
      ) x
     GROUP BY user_id
  ),
  u AS (
    SELECT p.id, p.username, p.avatar_url,
           c.resenas, c.listas, c.calificaciones, c.ver_despues, c.favoritos,
           c.resenas + c.listas + c.calificaciones + c.ver_despues + c.favoritos AS total
      FROM por_usuario c JOIN profiles p ON p.id = c.user_id
     ORDER BY total DESC, p.id LIMIT 20
  )
  SELECT jsonb_build_object(
    'topCalificadas', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'media_id', media_id, 'media_type', media_type, 'title', title,
        'poster_path', poster_path, 'count', n) ORDER BY n DESC, primero) FROM r), '[]'),
    'topVerDespues', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'media_id', media_id, 'media_type', media_type, 'title', title,
        'poster_path', poster_path, 'count', n) ORDER BY n DESC, primero) FROM w), '[]'),
    'topUsuarios', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', id, 'username', username, 'avatar_url', avatar_url,
        'resenas', resenas, 'listas', listas, 'calificaciones', calificaciones,
        'verDespues', ver_despues, 'favoritos', favoritos, 'total', total)
        ORDER BY total DESC, id) FROM u), '[]')
  );
$$;

REVOKE ALL ON FUNCTION public.admin_contenido_historico() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_contenido_historico() TO service_role;


-- ── 2. Totales y últimos 7 días (Resumen) ──────────────────────────────────
-- Días de Argentina, hoy incluido. Los top de la semana desde las 0 h de hace
-- 6 días, con el mismo criterio de título y empates que los de siempre.

CREATE OR REPLACE FUNCTION public.admin_contenido_semana()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH hoy AS (SELECT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS d),
  desde AS (SELECT ((SELECT d FROM hoy) - 6)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AS t),
  dias AS (SELECT generate_series((SELECT d FROM hoy) - 6, (SELECT d FROM hoy), interval '1 day')::date AS dia),
  ra AS (SELECT (rated_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS dia, count(*) AS n
           FROM ratings WHERE rated_at >= (SELECT t FROM desde) GROUP BY 1),
  rv AS (SELECT (created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS dia, count(*) AS n
           FROM reviews WHERE created_at >= (SELECT t FROM desde) GROUP BY 1),
  li AS (SELECT (created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS dia, count(*) AS n
           FROM lists WHERE created_at >= (SELECT t FROM desde) GROUP BY 1),
  rs AS (
    SELECT media_id, media_type, count(*) AS n,
           (array_agg(id ORDER BY id))[1] AS primero,
           (array_agg(title ORDER BY id))[1] AS title,
           (array_agg(poster_path ORDER BY id))[1] AS poster_path
      FROM ratings WHERE rated_at >= (SELECT t FROM desde)
     GROUP BY media_id, media_type ORDER BY n DESC, primero LIMIT 5
  ),
  ws AS (
    SELECT media_id, media_type, count(*) AS n,
           (array_agg(id ORDER BY id))[1] AS primero,
           (array_agg(title ORDER BY id))[1] AS title,
           (array_agg(poster_path ORDER BY id))[1] AS poster_path
      FROM watchlist WHERE added_at >= (SELECT t FROM desde)
     GROUP BY media_id, media_type ORDER BY n DESC, primero LIMIT 5
  )
  SELECT jsonb_build_object(
    'totales', jsonb_build_object(
      'resenas', (SELECT count(*) FROM reviews),
      'listas', (SELECT count(*) FROM lists)),
    'porDia', (SELECT jsonb_agg(jsonb_build_object(
        'dia', to_char(dias.dia, 'YYYY-MM-DD'),
        'resenas', coalesce(rv.n, 0),
        'calificaciones', coalesce(ra.n, 0),
        'listas', coalesce(li.n, 0)) ORDER BY dias.dia)
      FROM dias LEFT JOIN ra USING (dia) LEFT JOIN rv USING (dia) LEFT JOIN li USING (dia)),
    'semana', jsonb_build_object(
      'calificadas', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'media_id', media_id, 'media_type', media_type, 'title', title,
          'poster_path', poster_path, 'count', n) ORDER BY n DESC, primero) FROM rs), '[]'),
      'agregadas', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'media_id', media_id, 'media_type', media_type, 'title', title,
          'poster_path', poster_path, 'count', n) ORDER BY n DESC, primero) FROM ws), '[]'))
  );
$$;

REVOKE ALL ON FUNCTION public.admin_contenido_semana() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_contenido_semana() TO service_role;


-- ── 3. Los conteos del resumen general (overview) ─────────────────────────
-- SECURITY DEFINER por auth.users, que PostgREST no expone. Devuelve los
-- grupos y la ruta termina de contar: las plataformas se normalizan en
-- JavaScript (normalizeSavedPlatforms, ids viejos canonizados), así que acá
-- van las combinaciones tal cual con cuántos perfiles tiene cada una.

CREATE OR REPLACE FUNCTION public.admin_overview_conteos()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'usuarios', (SELECT count(*) FROM auth.users),
    'confirmados', (SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NOT NULL),
    'meses', (SELECT coalesce(jsonb_agg(jsonb_build_object('mes', mes, 'total', n)), '[]') FROM (
        SELECT to_char(created_at AT TIME ZONE 'America/Argentina/Buenos_Aires', 'YYYY-MM') AS mes, count(*) AS n
          FROM auth.users GROUP BY 1) m),
    'perfiles', (SELECT count(*) FROM profiles),
    'completado', (SELECT count(*) FROM profiles WHERE onboarding_completed_at IS NOT NULL),
    'salteado', (SELECT count(*) FROM profiles WHERE onboarding_completed_at IS NULL AND onboarding_skipped IS TRUE),
    -- En el orden del primer perfil (por id) con cada combinación: la ruta
    -- suma en ese orden y los empates quedan como cuando recorría los perfiles.
    'plataformas', (SELECT coalesce(jsonb_agg(jsonb_build_object('ids', fp, 'n', n) ORDER BY primero), '[]') FROM (
        SELECT favorite_platforms AS fp, count(*) AS n, min(id::text) AS primero FROM profiles
         WHERE cardinality(favorite_platforms) > 0 GROUP BY 1) f),
    'paises', (SELECT coalesce(jsonb_agg(jsonb_build_object('country', country, 'n', n)), '[]') FROM (
        SELECT country, count(*) AS n FROM profiles
         WHERE coalesce(country, '') <> '' AND coalesce(country_source, '') <> '' GROUP BY 1) c)
  );
$$;

REVOKE ALL ON FUNCTION public.admin_overview_conteos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_overview_conteos() TO service_role;


-- ── 5. Los conteos del aviso de la app, en una pasada ──────────────────────
-- Lo mismo que los 14 `count exact` que hacía la ruta: los de tienda y los
-- descartes desde `p_desde`; "mostrado" y "salió en la 2ª página" desde
-- `p_desde_descartes`.

CREATE OR REPLACE FUNCTION public.admin_aviso_app_conteos(p_desde timestamptz, p_desde_descartes timestamptz)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'play_store', jsonb_build_object(
      'aviso_app_mostrado',   count(*) FILTER (WHERE name = 'aviso_app_mostrado'   AND props->>'tienda' = 'play_store' AND created_at >= p_desde),
      'aviso_app_descargar',  count(*) FILTER (WHERE name = 'aviso_app_descargar'  AND props->>'tienda' = 'play_store' AND created_at >= p_desde),
      'aviso_app_seguir_web', count(*) FILTER (WHERE name = 'aviso_app_seguir_web' AND props->>'tienda' = 'play_store' AND created_at >= p_desde)),
    'app_store', jsonb_build_object(
      'aviso_app_mostrado',   count(*) FILTER (WHERE name = 'aviso_app_mostrado'   AND props->>'tienda' = 'app_store' AND created_at >= p_desde),
      'aviso_app_descargar',  count(*) FILTER (WHERE name = 'aviso_app_descargar'  AND props->>'tienda' = 'app_store' AND created_at >= p_desde),
      'aviso_app_seguir_web', count(*) FILTER (WHERE name = 'aviso_app_seguir_web' AND props->>'tienda' = 'app_store' AND created_at >= p_desde)),
    'mostrado',        count(*) FILTER (WHERE name = 'aviso_app_mostrado' AND created_at >= p_desde_descartes),
    'buscador',        count(*) FILTER (WHERE name = 'aviso_app_descartado' AND props->>'motivo' = 'buscador' AND created_at >= p_desde),
    'buscadorDespues', count(*) FILTER (WHERE name = 'aviso_app_mostrado' AND props->>'entrada' = 'buscador' AND created_at >= p_desde_descartes),
    'enApp',           count(*) FILTER (WHERE name = 'aviso_app_descartado' AND props->>'motivo' = 'en_app' AND created_at >= p_desde),
    'senales', jsonb_build_object(
      'marca',        count(*) FILTER (WHERE name = 'aviso_app_descartado' AND props->>'senal' = 'marca'        AND created_at >= p_desde),
      'referrer',     count(*) FILTER (WHERE name = 'aviso_app_descartado' AND props->>'senal' = 'referrer'     AND created_at >= p_desde),
      'display_mode', count(*) FILTER (WHERE name = 'aviso_app_descartado' AND props->>'senal' = 'display_mode' AND created_at >= p_desde),
      'standalone',   count(*) FILTER (WHERE name = 'aviso_app_descartado' AND props->>'senal' = 'standalone'   AND created_at >= p_desde))
  )
  FROM analytics_events
  WHERE is_bot = false
    AND name IN ('aviso_app_mostrado', 'aviso_app_descargar', 'aviso_app_seguir_web', 'aviso_app_descartado')
    AND created_at >= least(p_desde, p_desde_descartes);
$$;

REVOKE ALL ON FUNCTION public.admin_aviso_app_conteos(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_aviso_app_conteos(timestamptz, timestamptz) TO service_role;


-- ── 4. El precálculo, con lo nuevo ─────────────────────────────────────────
-- Igual a la de producción del 29/11 más cuatro claves en 'rapido':
-- admin_contenido_historico, analytics_origen_visitas:7 y :30, y
-- mail_prueba_resultado:mail-1 (la prueba de app/api/admin/mail-prueba).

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
  IF p_grupo = 'rapido' THEN
    BEGIN
      PERFORM public.analytics_resumir(hoy - 1, hoy);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'admin_panel_precalcular analytics_resumir: %', SQLERRM;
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
      ('rapido', 'analytics_descargar_resumen:7',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_resumen(7) x'),
      ('rapido', 'analytics_descargar_resumen:30',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_resumen(30) x'),
      ('rapido', 'analytics_descargar_dispositivos:7',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_dispositivos(7) x'),
      ('rapido', 'analytics_descargar_dispositivos:30',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_dispositivos(30) x'),
      -- "Medición de la app" e "Idioma de la app", desde el 27/10.
      ('rapido', 'admin_app_medicion',
         'SELECT public.admin_app_medicion()'),
      ('rapido', 'admin_idioma_app',
         'SELECT public.admin_idioma_app()'),
      -- Desde el 29/11 (supabase-panel-rapido-2026-11.sql): los top de
      -- siempre de Métricas, de dónde vienen las visitas y la prueba de mail.
      ('rapido', 'admin_contenido_historico',
         'SELECT public.admin_contenido_historico()'),
      ('rapido', 'analytics_origen_visitas:7',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_origen_visitas(7) x'),
      ('rapido', 'analytics_origen_visitas:30',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_origen_visitas(30) x'),
      ('rapido', 'mail_prueba_resultado:mail-1',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.mail_prueba_resultado(''mail-1'') x'),
      ('lento',  'retencion_cohortes:12',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_cohortes(12) x'),
      ('lento',  'retencion_por_dia:14',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_por_dia(14) x'),
      ('lento',  'retencion_app_instalaciones_v2:12',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_app_instalaciones_v2(12) x'),
      ('lento',  'retencion_embudo_registro_v2:90',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_embudo_registro_v2(90) x'),
      ('lento',  'retencion_sesiones_primera_semana:90',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_sesiones_primera_semana(90) x'),
      ('lento',  'retencion_comportamiento:90',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_comportamiento(90) x'),
      ('lento',  'analytics_medicion',
         'SELECT to_jsonb(x) FROM public.analytics_medicion x')
    ) AS v(grupo, clave, consulta)
    WHERE v.grupo = p_grupo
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

REVOKE ALL ON FUNCTION public.admin_panel_precalcular(text) FROM PUBLIC, anon, authenticated;

-- Cuánto tarda cada clave (la columna milisegundos la llena el precálculo):
--   SELECT clave, milisegundos, calculado_en FROM admin_panel_precalculado ORDER BY milisegundos DESC;
