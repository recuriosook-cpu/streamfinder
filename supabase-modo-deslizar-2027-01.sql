-- ================================================================
-- GLYNBOX — El modo deslizar nuevo (app 1.0.32)
-- Seguro de correr más de una vez. No cambia datos.
-- ================================================================
--
--   1. El aviso "¡Cambió el Modo deslizar!" se guarda en la cuenta: la clave
--      'cambio-deslizar' en `tarjetas_cerradas`. Correrlo antes de que salga la
--      1.0.32: sin esto, queda guardado sólo en el teléfono.
--   2. `admin_app_medicion()` (la de supabase-panel-listas-perfil-2027-01.sql)
--      suma `comparacion` y `marcas` a 'deslizar', y separa las tarjetas nuevas
--      de las de antes. El resto de la función queda igual.
-- ================================================================

ALTER TABLE public.tarjetas_cerradas DROP CONSTRAINT IF EXISTS tarjetas_cerradas_tarjeta_check;
ALTER TABLE public.tarjetas_cerradas ADD CONSTRAINT tarjetas_cerradas_tarjeta_check
  CHECK (tarjeta IN ('completar-perfil', 'burbuja-que-ver', 'cambio-deslizar'));

CREATE OR REPLACE FUNCTION public.admin_app_medicion()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
WITH
-- Onboarding: el flujo sale de la plataforma y de props.flujo.
onb AS (
  SELECT name, anon_id, created_at, props->>'paso' AS paso,
         CASE WHEN platform = 'mobile'
              THEN CASE WHEN props->>'flujo' = 'corto' THEN 'app_corto' ELSE 'app_viejo' END
              ELSE CASE WHEN props->>'flujo' = 'corto' THEN 'web_corto' ELSE 'web' END
         END AS flujo
    FROM analytics_events
   WHERE is_bot = false
     AND name IN ('onboarding_step_viewed', 'onboarding_skipped')
),
-- "Vio sus recomendaciones", el último paso de los flujos cortos.
recos AS (
  SELECT anon_id, created_at,
         CASE WHEN platform = 'mobile' THEN 'app_corto' ELSE 'web_corto' END AS flujo
    FROM analytics_events
   WHERE is_bot = false
     AND name = 'page_view'
     AND path = '/onboarding/recomendaciones'
),
-- Cuántos pasos tiene cada flujo (FLUJOS en la ruta).
flujos(flujo, pasos) AS (
  VALUES ('app_corto', 3), ('app_viejo', 6), ('web_corto', 3), ('web', 5)
),
onb_flujos AS (
  SELECT f.flujo,
         (SELECT min(t.created_at) FROM (SELECT created_at FROM onb WHERE onb.flujo = f.flujo
                                          UNION ALL SELECT created_at FROM recos WHERE recos.flujo = f.flujo) t) AS desde,
         (SELECT max(t.created_at) FROM (SELECT created_at FROM onb WHERE onb.flujo = f.flujo
                                          UNION ALL SELECT created_at FROM recos WHERE recos.flujo = f.flujo) t) AS ultimo,
         (SELECT count(DISTINCT anon_id) FROM recos WHERE recos.flujo = f.flujo) AS recos,
         (SELECT count(DISTINCT anon_id) FROM onb
           WHERE onb.flujo = f.flujo AND onb.name = 'onboarding_skipped'
             AND NOT coalesce(onb.paso = ANY (ARRAY(SELECT g::text FROM generate_series(1, f.pasos) g)), false)
         ) AS saltos_sin_paso,
         (SELECT coalesce(jsonb_agg(jsonb_build_object('paso', p.paso, 'vieron', p.vieron, 'saltearon', p.saltearon)), '[]')
            FROM (SELECT paso,
                         count(DISTINCT anon_id) FILTER (WHERE name = 'onboarding_step_viewed') AS vieron,
                         count(DISTINCT anon_id) FILTER (WHERE name = 'onboarding_skipped') AS saltearon
                    FROM onb WHERE onb.flujo = f.flujo
                   GROUP BY paso) p
         ) AS pasos
    FROM flujos f
),
-- Notificaciones: el camino es el origen, salvo los builds de prueba de la
-- 1.0.16, que mandaban origen 'recordatorio' y el camino en momento.
push AS (
  SELECT name, anon_id, created_at, props->>'resultado' AS resultado,
         CASE WHEN coalesce(props->>'origen', 'sin origen') = 'recordatorio'
              THEN coalesce(props->>'momento', 'recordatorio')
              ELSE coalesce(props->>'origen', 'sin origen')
         END AS camino
    FROM analytics_events
   WHERE is_bot = false
     AND name IN ('push_ofrecido', 'push_aceptado', 'push_ahora_no', 'push_ajustes_abiertos',
                  'push_activado', 'push_provisional', 'push_provisional_resultado')
),
push_personas AS (
  SELECT camino, anon_id, min(created_at) AS primero,
         bool_or(name = 'push_ofrecido') AS vio,
         bool_or(name IN ('push_aceptado', 'push_ajustes_abiertos')) AS toco,
         -- Antes de la 1.0.16 no existía push_activado.
         bool_or(name = 'push_activado' OR (name = 'push_aceptado' AND resultado = 'granted')) AS activo,
         bool_or(name = 'push_ahora_no') AS ahora_no
    FROM push
   GROUP BY camino, anon_id
),
caminos AS (
  SELECT camino, min(primero) AS primero,
         count(*) FILTER (WHERE vio) AS vieron,
         count(*) FILTER (WHERE toco) AS tocaron,
         count(*) FILTER (WHERE activo) AS activaron,
         count(*) FILTER (WHERE ahora_no) AS ahora_no,
         count(*) FILTER (WHERE vio AND NOT toco AND NOT ahora_no) AS sin_responder
    FROM push_personas
   GROUP BY camino
),
-- Modo deslizar, de toda la historia: los contadores de cada día por
-- instalación. "primero" y "desde" son el primer evento de ese día.
desl AS (
  SELECT b.anon_id, b.primer_evento, k.key, k.value::bigint AS n
    FROM analytics_dia_instalacion b
    CROSS JOIN LATERAL jsonb_each_text(b.contadores) k
   WHERE k.key LIKE 'deslizar\_%'
),
-- Desde la 1.0.32 la acción es 'v2|lugar|qué|marcas': lugar 'que_ver' o 'lista';
-- qué 'tarjeta', 'repaso' (volvió y marcó algo más) o 'deshacer'; marcas
-- 'me_gusto+estrellas' o 'nada' (`lib/medicionDeslizar.ts` de glynbox-mobile).
desl_v2 AS (
  SELECT anon_id, primer_evento, n,
         split_part(key, '|', 2) AS lugar,
         split_part(key, '|', 3) AS que,
         string_to_array(nullif(split_part(key, '|', 4), 'nada'), '+') AS marcas
    FROM desl
   WHERE key LIKE 'deslizar\_accion:v2|%'
),
-- Tarjetas por persona en "Qué ver": hasta la 1.0.31, sus acciones menos las que
-- deshizo, sin bajar de cero; desde la 1.0.32, las que pasó (volver no resta).
tarjetas AS (
  SELECT anon_id,
         greatest(0, coalesce(sum(n) FILTER (WHERE key LIKE 'deslizar\_accion:%' AND key NOT LIKE '%:v2|%'), 0)
                   - coalesce(sum(n) FILTER (WHERE key = 'deslizar_deshacer'), 0))
         + coalesce(sum(n) FILTER (WHERE key LIKE 'deslizar\_accion:v2|que\_ver|tarjeta|%'), 0) AS n
    FROM desl
   WHERE key NOT LIKE 'deslizar\_abierto:lista%' AND key NOT LIKE 'deslizar\_accion:v2|lista|%'
   GROUP BY anon_id
),
-- Antes y ahora. "Antes" son los 30 días previos a la primera tarjeta nueva (o
-- los últimos 30, si no hay ninguna); "ahora", los últimos 30.
corte AS (
  SELECT coalesce((SELECT min(primer_evento) FROM desl_v2), now()) AS desde
),
comparar AS (
  SELECT 'antes' AS version, 'que_ver' AS lugar, d.anon_id, d.primer_evento,
         sum(d.n) AS tarjetas,
         coalesce(sum(d.n) FILTER (WHERE d.key <> 'deslizar_accion:pasar'), 0) AS marcadas,
         coalesce(sum(d.n) FILTER (WHERE d.key <> 'deslizar_accion:pasar'), 0) AS calificaciones
    FROM desl d, corte c
   WHERE d.key LIKE 'deslizar\_accion:_%' AND d.key NOT LIKE '%:v2|%'
     AND d.primer_evento < c.desde AND d.primer_evento >= c.desde - interval '30 days'
   GROUP BY d.anon_id, d.primer_evento
  UNION ALL
  SELECT 'ahora', lugar, anon_id, primer_evento,
         coalesce(sum(n) FILTER (WHERE que = 'tarjeta'), 0),
         coalesce(sum(n) FILTER (WHERE que = 'tarjeta' AND marcas IS NOT NULL), 0),
         coalesce(sum(n * cardinality(marcas)) FILTER (WHERE que IN ('tarjeta', 'repaso')), 0)
    FROM desl_v2
   WHERE primer_evento >= now() - interval '30 days'
   GROUP BY lugar, anon_id, primer_evento
),
-- "Por día" es por persona y día en que lo usó: así 30 días y una semana se
-- pueden comparar.
comparacion AS (
  SELECT version, lugar,
         count(DISTINCT anon_id) AS personas,
         sum(tarjetas) AS tarjetas,
         round(sum(tarjetas) / nullif(count(*) FILTER (WHERE tarjetas > 0), 0), 1) AS por_dia,
         round(100.0 * sum(marcadas) / nullif(sum(tarjetas), 0), 1) AS marcadas_100,
         round(100.0 * sum(calificaciones) / nullif(sum(tarjetas), 0), 1) AS calificaciones_100
    FROM comparar
   GROUP BY version, lugar
),
marcas_v2 AS (
  SELECT d.lugar, m.marca, sum(d.n) AS veces
    FROM desl_v2 d CROSS JOIN LATERAL unnest(d.marcas) AS m(marca)
   WHERE d.que IN ('tarjeta', 'repaso') AND d.primer_evento >= now() - interval '30 days'
   GROUP BY d.lugar, m.marca
),
-- Anuncios, últimos 30 días.
cargados AS (
  SELECT nullif(split_part(detalle, '|', 1), '') AS ubicacion,
         nullif(split_part(detalle, '|', 2), '') AS plataforma,
         dia, eventos
    FROM analytics_dia_evento
   WHERE is_bot = false
     AND name = 'ad_cargado'
     AND dia >= (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - 30
),
-- Vistos (`ad_visto`, desde la app 1.0.21) contra cargados del mismo lugar y
-- plataforma, desde el primer día COMPLETO con vistos: el 18/11 llegaron
-- recién desde que /api/track los aceptó, y contra los cargados de todo el
-- día darían de menos. `reusado` = se cargó para otro lugar y se vio en este.
vistos AS (
  SELECT nullif(split_part(detalle, '|', 1), '') AS ubicacion,
         nullif(split_part(detalle, '|', 2), '') AS plataforma,
         split_part(detalle, '|', 3) = 'true' AS reusado,
         dia, eventos
    FROM analytics_dia_evento
   WHERE is_bot = false
     AND name = 'ad_visto'
     AND dia >= (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - 30
),
vistos_desde AS (
  SELECT min(dia) + 1 AS dia FROM vistos
),
vistos_lugar AS (
  SELECT coalesce(c.ubicacion, v.ubicacion) AS ubicacion,
         coalesce(c.plataforma, v.plataforma) AS plataforma,
         coalesce(c.cargados, 0) AS cargados,
         coalesce(v.propios, 0) AS vistos,
         coalesce(v.reusados, 0) AS reusados
    FROM (SELECT ubicacion, plataforma, sum(eventos) AS cargados
            FROM cargados, vistos_desde d
           WHERE ubicacion IS NOT NULL AND cargados.dia >= d.dia
           GROUP BY 1, 2) c
    FULL JOIN (SELECT ubicacion, plataforma,
                      sum(eventos) FILTER (WHERE NOT reusado) AS propios,
                      sum(eventos) FILTER (WHERE reusado) AS reusados
                 FROM vistos, vistos_desde d
                WHERE ubicacion IS NOT NULL AND vistos.dia >= d.dia
                GROUP BY 1, 2) v
      ON v.ubicacion = c.ubicacion AND v.plataforma = c.plataforma
),
-- El anuncio del modo deslizar: lo pasaron o cerraron la pantalla ahí. Sale de
-- los eventos sueltos, que se guardan 60 días.
en_deslizar AS (
  SELECT p.plataforma,
         (SELECT coalesce(sum(v.eventos), 0) FROM vistos v
           WHERE v.ubicacion = 'modo-deslizar' AND v.plataforma = p.plataforma) AS vistos,
         count(e.name) FILTER (WHERE e.name = 'ad_pasado') AS pasaron,
         count(e.name) FILTER (WHERE e.name = 'ad_pasado' AND e.props->>'via' = 'boton') AS con_boton,
         count(e.name) FILTER (WHERE e.name = 'ad_salida') AS salieron
    FROM (VALUES ('android'), ('ios')) p(plataforma)
    LEFT JOIN analytics_events e
      ON e.is_bot = false
     AND e.name IN ('ad_pasado', 'ad_salida')
     AND e.props->>'ubicacion' = 'modo-deslizar'
     AND e.props->>'plataforma' = p.plataforma
     AND e.created_at >= ((now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - 30)::timestamp
                           AT TIME ZONE 'America/Argentina/Buenos_Aires'
   GROUP BY p.plataforma
),
-- El carrusel de listas del perfil, en el propio y en los ajenos.
listas_perfil AS (
  SELECT p.propio,
         count(e.name) FILTER (WHERE e.name = 'perfil_listas_visto') AS vistas,
         count(DISTINCT e.anon_id) AS personas,
         count(e.name) FILTER (WHERE e.props->>'destino' = 'lista') AS listas,
         count(e.name) FILTER (WHERE e.props->>'destino' = 'ver-todas') AS ver_todas,
         count(e.name) FILTER (WHERE e.props->>'destino' = 'crear') AS crear,
         count(DISTINCT e.anon_id) FILTER (WHERE e.name = 'perfil_listas_toque') AS tocaron
    FROM (VALUES (true), (false)) p(propio)
    LEFT JOIN analytics_events e
      ON e.is_bot = false
     AND e.name IN ('perfil_listas_visto', 'perfil_listas_toque')
     AND e.props->>'perfil_propio' = p.propio::text
     AND e.created_at >= now() - interval '30 days'
   GROUP BY p.propio
),
fallos AS (
  SELECT coalesce(context->>'ubicacion', '') AS ubicacion,
         count(*) AS total,
         count(*) FILTER (WHERE coalesce(context->>'code', '') LIKE '%no-fill%') AS sin_relleno
    FROM client_errors
   WHERE scope = 'ads.load'
     AND created_at >= now() - interval '30 days'
   GROUP BY 1
)
SELECT jsonb_build_object(
  'onboarding', (SELECT jsonb_agg(to_jsonb(o)) FROM onb_flujos o),
  'notificaciones', jsonb_build_object(
    'desde', (SELECT min(created_at) FROM push),
    'caminos', (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.primero), '[]') FROM caminos c),
    'provisional', (SELECT jsonb_build_object(
        'loTienen',     count(DISTINCT anon_id) FILTER (WHERE name = 'push_provisional'),
        'normales',     count(DISTINCT anon_id) FILTER (WHERE name = 'push_provisional_resultado' AND resultado = 'normales'),
        'desactivadas', count(DISTINCT anon_id) FILTER (WHERE name = 'push_provisional_resultado' AND resultado = 'desactivadas'))
      FROM push)
  ),
  'deslizar', jsonb_build_object(
    'desde', (SELECT min(primer_evento) FROM desl),
    'aperturas', (SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.primero), '[]')
                    FROM (SELECT substr(key, length('deslizar_abierto:') + 1) AS origen,
                                 min(primer_evento) AS primero, sum(n) AS veces,
                                 count(DISTINCT anon_id) AS personas
                            FROM desl WHERE key LIKE 'deslizar\_abierto:%' GROUP BY 1) a),
    'personas', (SELECT count(*) FROM tarjetas),
    'tarjetasPromedio', (SELECT round(avg(n), 1) FROM tarjetas),
    'tarjetasMediana', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY n) FROM tarjetas),
    'acciones', (SELECT coalesce(jsonb_object_agg(accion, veces), '{}')
                   FROM (SELECT substr(key, length('deslizar_accion:') + 1) AS accion, sum(n) AS veces
                           FROM desl WHERE key LIKE 'deslizar\_accion:_%' AND key NOT LIKE '%:v2|%' GROUP BY 1) x),
    'totalAcciones', (SELECT coalesce(sum(n), 0) FROM desl
                       WHERE key LIKE 'deslizar\_accion:%' AND key NOT LIKE '%:v2|%'),
    'deshechas', (SELECT coalesce(sum(n), 0) FROM desl WHERE key = 'deslizar_deshacer'),
    'comparacion', (SELECT coalesce(jsonb_agg(to_jsonb(c)), '[]') FROM comparacion c),
    'marcas', (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.veces DESC), '[]') FROM marcas_v2 m)
  ),
  'listasPerfil', (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.propio DESC) FROM listas_perfil l),
  'anuncios', jsonb_build_object(
    -- El diagnóstico de Ajustes cuenta para "desde" y no para "sin lugar",
    -- como antes; la ruta lo saca de la lista.
    'desde', (SELECT min(dia)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'
                FROM cargados WHERE ubicacion IS NOT NULL),
    'sinLugar', (SELECT coalesce(sum(eventos), 0) FROM cargados WHERE ubicacion IS NULL),
    'cargados', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]')
                   FROM (SELECT ubicacion, sum(eventos) AS cargados,
                                coalesce(sum(eventos) FILTER (WHERE plataforma = 'android'), 0) AS android,
                                coalesce(sum(eventos) FILTER (WHERE plataforma = 'ios'), 0) AS ios
                           FROM cargados WHERE ubicacion IS NOT NULL GROUP BY ubicacion) x),
    'fallos', (SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.ubicacion), '[]') FROM fallos f),
    'vistosDesde', (SELECT dia::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' FROM vistos_desde),
    'vistos', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM vistos_lugar x
                WHERE x.plataforma IN ('android', 'ios')),
    'enDeslizar', (SELECT jsonb_agg(to_jsonb(x)) FROM en_deslizar x)
  )
)
$function$
;
