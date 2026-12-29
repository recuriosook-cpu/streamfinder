-- ════════════════════════════════════════════════════════════════════════════
-- El portugués en la web — 28/12/2026
--
-- 1. `reviews.body_pt`: las reseñas de @Ferlageok en portugués, como `body_en`
--    (lib/traducir-resenas.ts).
-- 2. `ficha_glynbox.resenas_pt`: cuáles van al índice de Google en portugués.
-- 3. Recomendaciones y reseñas de Ferlage: título y texto en portugués.
-- 4. El portugués en "Idioma de la app" de /admin/metricas.
--
-- Las funciones parten de la definición que estaba en producción ese día, con el
-- portugués agregado. Correr ANTES de publicar la web. Seguro de correr más de
-- una vez, y la web de antes sigue andando con esto corrido.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ── 1. Reseñas ──────────────────────────────────────────────────────────────

ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS body_pt text;
COMMENT ON COLUMN public.reviews.body_pt IS
  'Traducción al portugués de Brasil de body. Sólo se muestra en las reseñas de @Ferlageok, en /pt.';

CREATE OR REPLACE FUNCTION public.reviews_body_en_vieja()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.body IS DISTINCT FROM OLD.body AND NEW.body_en IS NOT DISTINCT FROM OLD.body_en THEN
    NEW.body_en := NULL;
  END IF;
  IF NEW.body IS DISTINCT FROM OLD.body AND NEW.body_pt IS NOT DISTINCT FROM OLD.body_pt THEN
    NEW.body_pt := NULL;
  END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.reviews_limpiar_etiquetas()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.body    := public.resena_sin_etiquetas(NEW.body);
  NEW.body_en := public.resena_sin_etiquetas(NEW.body_en);
  NEW.body_pt := public.resena_sin_etiquetas(NEW.body_pt);
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.reviews_traducir()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.body IS NULL OR btrim(NEW.body) = '' THEN RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' AND NEW.body IS NOT DISTINCT FROM OLD.body AND NEW.body_en IS NOT NULL
     AND NEW.body_pt IS NOT NULL THEN
    RETURN NULL;
  END IF;
  PERFORM net.http_post(
    url := 'https://www.glynbox.com/api/cron/traducir-resenas',
    body := jsonb_build_object('id', NEW.id),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'glynbox_cron_secret')
    ),
    timeout_milliseconds := 60000
  );
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Nunca frena la publicación: el barrido de cada hora la traduce igual.
  RAISE WARNING 'reviews_traducir %: %', NEW.id, SQLERRM;
  RETURN NULL;
END
$function$;

CREATE OR REPLACE TRIGGER reviews_0_limpiar_etiquetas
  BEFORE INSERT OR UPDATE OF body, body_en, body_pt ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.reviews_limpiar_etiquetas();

-- Guardar una traducción no cuenta como edición (tampoco la de portugués).
CREATE OR REPLACE TRIGGER reviews_updated_at
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW
  WHEN ((to_jsonb(OLD) - 'body_en' - 'body_pt' - 'updated_at') IS DISTINCT FROM (to_jsonb(NEW) - 'body_en' - 'body_pt' - 'updated_at'))
  EXECUTE FUNCTION public.handle_updated_at();


-- ── 2. Fichas indexables ────────────────────────────────────────────────────

ALTER TABLE public.ficha_glynbox ADD COLUMN IF NOT EXISTS resenas_pt integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.ficha_glynbox_recalcular()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  n integer;
BEGIN
  CREATE TEMP TABLE _fg ON COMMIT DROP AS
  WITH reales AS (
    SELECT r.media_type, r.media_id, r.rating, r.rated_at
    FROM ratings r
    LEFT JOIN profiles p ON p.id = r.user_id
    LEFT JOIN watched w ON w.user_id = r.user_id AND w.media_id = r.media_id
                       AND w.media_type = r.media_type AND w.origen LIKE 'deslizar%'
    WHERE r.media_type IN ('movie', 'tv')
      AND NOT (r.rating = 4 AND p.onboarding_completed_at IS NOT NULL
               AND r.rated_at <= p.onboarding_completed_at + interval '5 minutes')
      AND NOT (r.rating IN (2, 4) AND w.id IS NOT NULL)
  ),
  por_estrella AS (
    SELECT media_type, media_id, round(rating)::int AS estrella, count(*)::int AS c,
           sum(rating) AS suma, max(rated_at) AS ult
    FROM reales GROUP BY 1, 2, 3
  ),
  notas AS (
    SELECT media_type, media_id, sum(c)::int AS notas, sum(suma) / sum(c) AS promedio, max(ult) AS ult,
           jsonb_object_agg(estrella::text, c) AS dist
    FROM por_estrella GROUP BY 1, 2
  ),
  resenas AS (
    SELECT media_type, media_id,
           count(*) FILTER (WHERE length(btrim(coalesce(body, ''))) > 0)::int AS resenas,
           -- Escritas en Glynbox: las importadas de Letterboxd ya están publicadas allá.
           count(*) FILTER (WHERE length(btrim(coalesce(body, ''))) > 0
                              AND origen IS DISTINCT FROM 'letterboxd')::int AS resenas_propias,
           count(*) FILTER (WHERE length(btrim(coalesce(body_en, ''))) > 0)::int AS resenas_en,
           count(*) FILTER (WHERE length(btrim(coalesce(body_pt, ''))) > 0)::int AS resenas_pt,
           max(coalesce(updated_at, created_at)) AS ult
    FROM reviews WHERE media_type IN ('movie', 'tv') GROUP BY 1, 2
  ),
  recos AS (
    SELECT media_type, tmdb_id AS media_id, count(*)::int AS recomendaciones, max(created_at) AS ult
    FROM creator_recommendations WHERE media_type IN ('movie', 'tv') GROUP BY 1, 2
  ),
  despues AS (
    SELECT media_type, media_id, count(*)::int AS ver_despues
    FROM watchlist WHERE media_type IN ('movie', 'tv') GROUP BY 1, 2
  ),
  vistos AS (
    SELECT media_type, media_id, count(*)::int AS vistas
    FROM watched WHERE media_type IN ('movie', 'tv') GROUP BY 1, 2
  ),
  items_por_lista AS (
    SELECT list_id, count(*)::int AS items FROM list_items GROUP BY 1
  ),
  en_listas AS (
    SELECT li.media_type, li.media_id, l.id, l.title, li.added_at, p.username, ipl.items,
           -- Las 6 listas con más títulos (las más trabajadas), y de ahí las más recientes.
           row_number() OVER (PARTITION BY li.media_type, li.media_id
                              ORDER BY ipl.items DESC, l.updated_at DESC NULLS LAST) AS orden
    FROM list_items li
    JOIN lists l ON l.id = li.list_id AND l.is_public
    JOIN profiles p ON p.id = l.user_id
    JOIN items_por_lista ipl ON ipl.list_id = l.id
    WHERE li.media_type IN ('movie', 'tv')
      AND p.username IS NOT NULL AND p.blocked IS NOT TRUE AND p.hide_activity IS NOT TRUE
  ),
  listas AS (
    SELECT media_type, media_id, count(*)::int AS listas_total, max(added_at) AS ult,
           jsonb_agg(jsonb_build_object('id', id, 'titulo', title, 'usuario', username, 'items', items) ORDER BY orden)
             FILTER (WHERE orden <= 6) AS listas
    FROM en_listas GROUP BY 1, 2
  ),
  claves AS (
    SELECT media_type, media_id FROM notas
    UNION SELECT media_type, media_id FROM resenas
    UNION SELECT media_type, media_id FROM recos
    UNION SELECT media_type, media_id FROM despues
    UNION SELECT media_type, media_id FROM vistos
    UNION SELECT media_type, media_id FROM listas
  )
  SELECT k.media_type, k.media_id,
         coalesce(n.notas, 0) AS notas, round(n.promedio, 3) AS promedio, coalesce(n.dist, '{}') AS dist,
         coalesce(rs.resenas, 0) AS resenas, coalesce(rs.resenas_propias, 0) AS resenas_propias,
         coalesce(rs.resenas_en, 0) AS resenas_en, coalesce(rs.resenas_pt, 0) AS resenas_pt,
         coalesce(rc.recomendaciones, 0) AS recomendaciones,
         coalesce(d.ver_despues, 0) AS ver_despues, coalesce(v.vistas, 0) AS vistas,
         coalesce(l.listas_total, 0) AS listas_total, coalesce(l.listas, '[]') AS listas,
         -- Lo que cambia lo que se ve en la ficha: notas reales, reseñas, recomendaciones, listas.
         greatest(n.ult, rs.ult, rc.ult, l.ult) AS ultima_actividad
  FROM claves k
  LEFT JOIN notas n    USING (media_type, media_id)
  LEFT JOIN resenas rs USING (media_type, media_id)
  LEFT JOIN recos rc   USING (media_type, media_id)
  LEFT JOIN despues d  USING (media_type, media_id)
  LEFT JOIN vistos v   USING (media_type, media_id)
  LEFT JOIN listas l   USING (media_type, media_id);

  -- Sólo se escribe lo que cambió: en una base chica, reescribir 40 mil filas
  -- cada 6 horas es hinchazón y WAL de gusto.
  INSERT INTO ficha_glynbox AS f (media_type, media_id, notas, promedio, dist, resenas, resenas_propias, resenas_en, resenas_pt,
                                  recomendaciones, ver_despues, vistas, listas_total, listas, ultima_actividad, actualizado)
  SELECT media_type, media_id, notas, promedio, dist, resenas, resenas_propias, resenas_en, resenas_pt,
         recomendaciones, ver_despues, vistas, listas_total, listas, ultima_actividad, now()
  FROM _fg
  ON CONFLICT (media_type, media_id) DO UPDATE SET
    notas = EXCLUDED.notas, promedio = EXCLUDED.promedio, dist = EXCLUDED.dist,
    resenas = EXCLUDED.resenas, resenas_propias = EXCLUDED.resenas_propias, resenas_en = EXCLUDED.resenas_en, resenas_pt = EXCLUDED.resenas_pt,
    recomendaciones = EXCLUDED.recomendaciones, ver_despues = EXCLUDED.ver_despues,
    vistas = EXCLUDED.vistas, listas_total = EXCLUDED.listas_total, listas = EXCLUDED.listas,
    ultima_actividad = EXCLUDED.ultima_actividad, actualizado = now()
  WHERE (f.notas, f.promedio, f.dist, f.resenas, f.resenas_propias, f.resenas_en, f.resenas_pt, f.recomendaciones, f.ver_despues,
         f.vistas, f.listas_total, f.listas, f.ultima_actividad)
        IS DISTINCT FROM
        (EXCLUDED.notas, EXCLUDED.promedio, EXCLUDED.dist, EXCLUDED.resenas, EXCLUDED.resenas_propias, EXCLUDED.resenas_en, EXCLUDED.resenas_pt,
         EXCLUDED.recomendaciones, EXCLUDED.ver_despues, EXCLUDED.vistas, EXCLUDED.listas_total,
         EXCLUDED.listas, EXCLUDED.ultima_actividad);

  DELETE FROM ficha_glynbox f
  WHERE NOT EXISTS (SELECT 1 FROM _fg g WHERE g.media_type = f.media_type AND g.media_id = f.media_id);

  SELECT count(*) INTO n FROM _fg;
  RETURN n;
END;
$function$;


-- ── 3. Recomendaciones y reseñas de Ferlage ─────────────────────────────────
-- NULL: la web de antes de esto, o un envío que ya estaba empezado. Va el inglés.

ALTER TABLE public.push_recomendacion_corridas
  ADD COLUMN IF NOT EXISTS titulo_pt text,
  ADD COLUMN IF NOT EXISTS cuerpo_pt text;

-- Con otros parámetros es otra función: se saca la vieja para que la llamada
-- de tres no sea ambigua. Los dos nuevos tienen valor por defecto.
DROP FUNCTION IF EXISTS public.recomendacion_preparar(bigint, text, text);
CREATE OR REPLACE FUNCTION public.recomendacion_preparar(p_envio bigint, p_titulo_en text, p_cuerpo_en text, p_titulo_pt text DEFAULT NULL, p_cuerpo_pt text DEFAULT NULL)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_total integer;
BEGIN
  DELETE FROM push_recomendacion_destinos d
   USING push_recomendacion_corridas c
   WHERE c.envio_id = d.envio_id AND c.terminada_en < now() - interval '8 days';

  INSERT INTO push_recomendacion_corridas (envio_id, titulo_en, cuerpo_en, titulo_pt, cuerpo_pt)
  VALUES (p_envio, p_titulo_en, p_cuerpo_en, p_titulo_pt, p_cuerpo_pt);

  INSERT INTO push_recomendacion_destinos (envio_id, push_token, user_id)
  SELECT p_envio, u.push_token, u.user_id
    FROM user_devices u
    LEFT JOIN profiles p ON p.id = u.user_id
   WHERE coalesce(u.push_token, '') <> ''
     AND (p.notification_preferences->>'recomendaciones_ferlage') IS DISTINCT FROM 'false'
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_total = ROW_COUNT;

  UPDATE push_envios SET destinatarios = v_total WHERE id = p_envio;
  RETURN v_total;
END;
$function$;
REVOKE ALL ON FUNCTION public.recomendacion_preparar(bigint, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recomendacion_preparar(bigint, text, text, text, text) TO service_role;


-- ── 4. Idioma de la app ─────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.admin_idioma_app()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
WITH
dias AS (
  SELECT b.anon_id, b.ultimo_evento, b.primer_evento, b.idioma, b.ultimo_usuario
    FROM analytics_dia_instalacion b
   WHERE b.platform = 'mobile'
     AND b.dia >= (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - 30
     AND (b.contadores ? 'app_open' OR b.idioma IS NOT NULL)
),
inst AS (
  SELECT anon_id,
         (array_agg(idioma         ORDER BY ultimo_evento DESC) FILTER (WHERE idioma         IS NOT NULL))[1] AS idioma,
         (array_agg(ultimo_usuario ORDER BY ultimo_evento DESC) FILTER (WHERE ultimo_usuario IS NOT NULL))[1] AS usuario
    FROM dias
   GROUP BY anon_id
),
fin AS (
  SELECT i.idioma AS de_evento,
         CASE WHEN i.idioma IS NULL AND p.idioma IN ('es', 'en', 'pt') THEN p.idioma END AS de_cuenta
    FROM inst i
    LEFT JOIN profiles p ON i.idioma IS NULL AND p.id = i.usuario
),
cambios AS (
  SELECT CASE WHEN props->>'idioma' IN ('es', 'en', 'pt') THEN props->>'idioma' END AS idioma
    FROM analytics_events
   WHERE is_bot = false
     AND platform = 'mobile'
     AND name = 'idioma_cambiado'
     AND created_at >= now() - interval '30 days'
)
SELECT jsonb_build_object(
  'instalaciones', count(*),
  'es', jsonb_build_object(
    'total',  count(*) FILTER (WHERE coalesce(de_evento, de_cuenta) = 'es'),
    'evento', count(*) FILTER (WHERE de_evento = 'es'),
    'cuenta', count(*) FILTER (WHERE de_cuenta = 'es')),
  'en', jsonb_build_object(
    'total',  count(*) FILTER (WHERE coalesce(de_evento, de_cuenta) = 'en'),
    'evento', count(*) FILTER (WHERE de_evento = 'en'),
    'cuenta', count(*) FILTER (WHERE de_cuenta = 'en')),
  'pt', jsonb_build_object(
    'total',  count(*) FILTER (WHERE coalesce(de_evento, de_cuenta) = 'pt'),
    'evento', count(*) FILTER (WHERE de_evento = 'pt'),
    'cuenta', count(*) FILTER (WHERE de_cuenta = 'pt')),
  'sinDato', count(*) FILTER (WHERE de_evento IS NULL AND de_cuenta IS NULL),
  'desde', (SELECT min(primer_evento) FROM dias WHERE idioma IS NOT NULL),
  'cambios', jsonb_build_object(
    'aEs', (SELECT count(*) FROM cambios WHERE idioma = 'es'),
    'aEn', (SELECT count(*) FROM cambios WHERE idioma = 'en'),
    'aPt', (SELECT count(*) FROM cambios WHERE idioma = 'pt'))
)
FROM fin
$function$;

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

  -- Sesiones con algún evento en el rango, contadas con todos sus eventos.
  INSERT INTO analytics_sesion (session_id, anon_id, user_id, platform, eventos, paginas, inicio, fin)
  SELECT e.session_id,
         (array_agg(e.anon_id  ORDER BY e.created_at DESC))[1],
         (array_agg(e.user_id  ORDER BY e.created_at DESC) FILTER (WHERE e.user_id IS NOT NULL))[1],
         (array_agg(e.platform ORDER BY e.created_at DESC))[1],
         count(*),
         count(*) FILTER (WHERE e.name = 'page_view'),
         min(e.created_at),
         max(e.created_at)
    FROM analytics_events e
   WHERE e.is_bot = false
     AND e.session_id IN (SELECT DISTINCT x.session_id FROM analytics_events x
                           WHERE x.is_bot = false AND x.created_at >= t0 AND x.created_at < t1)
   GROUP BY e.session_id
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

COMMIT;

-- PostgREST: que vea las columnas y la función nuevas.
NOTIFY pgrst, 'reload schema';
