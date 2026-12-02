-- ================================================================
-- Wrapped en historias: pósters (2026-12-02)
--
-- Sobre supabase-wrapped-historias-2026-12.sql. Sólo cambia lo nuevo:
-- wrapped_anual y wrapped_vistas quedan como están.
--
--   actor, actriz, director  suman `posters`: hasta 4 de los títulos donde los
--                            vio, los más recientes primero.
--   genero                   nuevo: {id, posters}, hasta 4 de ese género, lo
--                            mejor calificado primero.
--   mes                      suma `posters`: hasta 4 de lo visto ese mes.
--
-- `p_genero` (opcional): la web pasa el `genero_id` de wrapped_anual, así los
-- pósters son de ese género aunque haya empate (dos géneros con la misma
-- cantidad y la misma fecha, del mismo título). Cambiar los parámetros obliga
-- a DROP + CREATE.
--
-- Todo en una transacción: si algo falla, no cambia nada.
-- ================================================================

BEGIN;

DROP FUNCTION public.wrapped_historias(uuid, integer);
DROP FUNCTION public.wrapped_historias_calculo(uuid, integer);

-- El cálculo de lo nuevo del Wrapped en historias, sin controles: lo llama
-- wrapped_historias. Cada pantalla trae su dato o null (se saltea).
CREATE OR REPLACE FUNCTION public.wrapped_historias_calculo(p_user uuid, p_anio integer, p_genero integer DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH d AS (
    SELECT make_timestamptz(p_anio,     1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires') AS desde,
           make_timestamptz(p_anio + 1, 1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires') AS hasta
  ),
  v AS (SELECT * FROM wrapped_vistas(p_anio, p_user)),
  ep AS (
    SELECT e.serie_id, e.temporada, e.capitulo, e.fecha
      FROM episodios_vistos e, d
     WHERE e.user_id = p_user AND e.fecha >= d.desde AND e.fecha < d.hasta
  ),
  -- Horas. Películas: su duración (sin dato, 110 min). Series con episodios
  -- marcados en el año: cada episodio con su duración (o la del episodio
  -- típico de la serie, o 45). Series vistas sin episodios marcados: una
  -- temporada estimada (episodios / temporadas × duración del episodio).
  min_pel AS (
    SELECT COALESCE(sum(COALESCE(t.runtime, 110)), 0) AS m
      FROM v LEFT JOIN tmdb_titulos t ON t.media_type = 'movie' AND t.media_id = v.media_id
     WHERE v.media_type = 'movie'
  ),
  min_ep AS (
    SELECT COALESCE(sum(COALESCE((s.runtimes ->> ep.capitulo::text)::integer, t.runtime_episodio, 45)), 0) AS m
      FROM ep
      LEFT JOIN tmdb_temporadas s ON s.serie_id = ep.serie_id AND s.temporada = ep.temporada
      LEFT JOIN tmdb_titulos t ON t.media_type = 'tv' AND t.media_id = ep.serie_id
  ),
  min_est AS (
    SELECT COALESCE(sum(
             GREATEST(1, round(COALESCE(t.episodios::numeric / NULLIF(t.temporadas, 0), 10)))
             * COALESCE(t.runtime_episodio, 45)), 0) AS m,
           count(*) AS series
      FROM v LEFT JOIN tmdb_titulos t ON t.media_type = 'tv' AND t.media_id = v.media_id
     WHERE v.media_type = 'tv'
       AND NOT EXISTS (SELECT 1 FROM ep WHERE ep.serie_id = v.media_id)
  ),
  -- Personas: en cuántos de los títulos vistos aparece (actor, actriz y director:
  -- 2 o más). Empate: el que va más arriba en los créditos, en promedio.
  personas AS (
    SELECT c.rol, c.person_id, p.nombre, p.foto, p.genero,
           count(DISTINCT (v.media_type, v.media_id)) AS titulos, avg(c.orden) AS orden
      FROM v
      JOIN tmdb_creditos c ON c.media_type = v.media_type AND c.media_id = v.media_id
      JOIN tmdb_personas p ON p.person_id = c.person_id
     WHERE c.rol = 'reparto' OR (c.rol = 'director' AND v.media_type = 'movie')
     GROUP BY c.rol, c.person_id, p.nombre, p.foto, p.genero
  ),
  actor AS (
    SELECT * FROM personas WHERE rol = 'reparto' AND genero = 2 AND titulos >= 2
     ORDER BY titulos DESC, orden, nombre LIMIT 1
  ),
  actriz AS (
    SELECT * FROM personas WHERE rol = 'reparto' AND genero = 1 AND titulos >= 2
     ORDER BY titulos DESC, orden, nombre LIMIT 1
  ),
  director AS (
    SELECT * FROM personas WHERE rol = 'director' AND titulos >= 2
     ORDER BY titulos DESC, orden, nombre LIMIT 1
  ),
  -- Puntaje del usuario a lo visto en el año (calificación o reseña con puntaje).
  notas AS (
    SELECT v.media_type, v.media_id, v.title, v.poster_path,
           COALESCE(r.rating, x.rating) AS puntaje,
           COALESCE(r.rated_at, x.created_at) AS cuando
      FROM v
      LEFT JOIN ratings r ON r.user_id = p_user AND r.media_type = v.media_type AND r.media_id = v.media_id
                         AND r.rating IS NOT NULL
      LEFT JOIN LATERAL (
        SELECT y.rating, y.created_at FROM reviews y
         WHERE y.user_id = p_user AND y.media_type = v.media_type AND y.media_id = v.media_id AND y.rating IS NOT NULL
         ORDER BY y.updated_at DESC NULLS LAST LIMIT 1
      ) x ON r.rating IS NULL
     WHERE COALESCE(r.rating, x.rating) IS NOT NULL
  ),
  extremos AS (
    SELECT count(*) AS n, max(puntaje) AS maximo, min(puntaje) AS minimo FROM notas
  ),
  -- Mes: títulos con fecha real (no de una carga) y episodios, en hora de Buenos Aires.
  eventos AS (
    SELECT v.fecha_real AS fecha FROM v WHERE v.fecha_real IS NOT NULL
    UNION ALL
    SELECT ep.fecha FROM ep
  ),
  meses AS (
    SELECT extract(month FROM e.fecha AT TIME ZONE 'America/Argentina/Buenos_Aires')::integer AS mes, count(*) AS n
      FROM eventos e GROUP BY 1
  ),
  -- El mes elegido: con 5 o más en el año y 2 o más en ese mes.
  mes_top AS (
    SELECT mes, n FROM meses
     WHERE (SELECT sum(n) FROM meses) >= 5 AND n >= 2
     ORDER BY n DESC, mes DESC LIMIT 1
  ),
  -- El género: el que pasa quien llama (la web pasa el `genero_id` de
  -- wrapped_anual, así los pósters son de ese) o, si no, la misma regla: sólo
  -- si el 60 % o más de lo visto tiene géneros; empate, el más reciente y
  -- después el id, para que siempre dé lo mismo.
  genero_top AS (
    SELECT COALESCE(p_genero, CASE
             WHEN count(*) > 0 AND count(*) FILTER (WHERE cardinality(v.genre_ids) > 0) >= 0.6 * count(*)
             THEN (SELECT g FROM v v2, unnest(v2.genre_ids) g
                    GROUP BY g ORDER BY count(*) DESC, max(v2.fecha) DESC, g LIMIT 1)
           END) AS id
      FROM v
  ),
  elegidas AS (
    SELECT 'actor' AS k, a.* FROM actor a
    UNION ALL SELECT 'actriz', a.* FROM actriz a
    UNION ALL SELECT 'director', a.* FROM director a
  ),
  -- Con los pósters de hasta 4 títulos donde los vio, los más recientes primero.
  persona_json AS (
    SELECT e.k, jsonb_build_object(
             'id', e.person_id, 'nombre', e.nombre, 'foto', e.foto, 'titulos', e.titulos,
             'posters', COALESCE((
               SELECT jsonb_agg(jsonb_build_object('titulo', x.title, 'poster_path', x.poster_path) ORDER BY x.fecha DESC)
                 FROM (SELECT v.title, v.poster_path, v.fecha
                         FROM v
                         JOIN tmdb_creditos c ON c.media_type = v.media_type AND c.media_id = v.media_id
                        WHERE c.person_id = e.person_id AND c.rol = e.rol AND v.poster_path IS NOT NULL
                          AND (e.rol = 'reparto' OR v.media_type = 'movie')
                        ORDER BY v.fecha DESC LIMIT 4) x), '[]'::jsonb)) AS j
      FROM elegidas e
  )
  SELECT jsonb_build_object(
    'minutos_peliculas',  (SELECT m FROM min_pel),
    'minutos_episodios',  (SELECT m FROM min_ep),
    'minutos_estimados',  (SELECT m FROM min_est),
    'series_estimadas',   (SELECT series FROM min_est),
    'horas_total',        round(((SELECT m FROM min_pel) + (SELECT m FROM min_ep) + (SELECT m FROM min_est)) / 60.0),
    'episodios',          (SELECT count(*) FROM ep),
    'actor',              (SELECT j FROM persona_json WHERE k = 'actor'),
    'actriz',             (SELECT j FROM persona_json WHERE k = 'actriz'),
    'director',           (SELECT j FROM persona_json WHERE k = 'director'),
    'mejor',              (SELECT CASE WHEN e.n >= 3 AND e.maximo > e.minimo THEN
                             (SELECT jsonb_build_object('media_type', media_type, 'media_id', media_id, 'titulo', title,
                                                        'poster_path', poster_path, 'puntaje', puntaje)
                                FROM notas ORDER BY puntaje DESC, cuando DESC LIMIT 1) END FROM extremos e),
    'peor',               (SELECT CASE WHEN e.n >= 3 AND e.maximo > e.minimo THEN
                             (SELECT jsonb_build_object('media_type', media_type, 'media_id', media_id, 'titulo', title,
                                                        'poster_path', poster_path, 'puntaje', puntaje)
                                FROM notas ORDER BY puntaje, cuando DESC LIMIT 1) END FROM extremos e),
    -- Hasta 4 pósters de lo visto ese mes (con fecha real), lo más reciente primero.
    'mes',                (SELECT jsonb_build_object('mes', m.mes, 'cantidad', m.n, 'posters', COALESCE((
                             SELECT jsonb_agg(jsonb_build_object('titulo', x.title, 'poster_path', x.poster_path) ORDER BY x.fecha_real DESC)
                               FROM (SELECT v.title, v.poster_path, v.fecha_real FROM v
                                      WHERE v.fecha_real IS NOT NULL AND v.poster_path IS NOT NULL
                                        AND extract(month FROM v.fecha_real AT TIME ZONE 'America/Argentina/Buenos_Aires') = m.mes
                                      ORDER BY v.fecha_real DESC LIMIT 4) x), '[]'::jsonb))
                             FROM mes_top m),
    -- Hasta 4 pósters del género: lo mejor calificado primero, después lo más reciente.
    'genero',             (SELECT jsonb_build_object('id', g.id, 'posters', COALESCE((
                             SELECT jsonb_agg(jsonb_build_object('titulo', x.title, 'poster_path', x.poster_path) ORDER BY x.orden)
                               FROM (SELECT v.title, v.poster_path,
                                            row_number() OVER (ORDER BY nt.puntaje DESC NULLS LAST, v.fecha DESC) AS orden
                                       FROM v
                                       LEFT JOIN notas nt ON nt.media_type = v.media_type AND nt.media_id = v.media_id
                                      WHERE g.id = ANY (v.genre_ids) AND v.poster_path IS NOT NULL
                                      ORDER BY nt.puntaje DESC NULLS LAST, v.fecha DESC LIMIT 4) x), '[]'::jsonb))
                             FROM genero_top g WHERE g.id IS NOT NULL)
  )
$function$;

-- Lo que llaman la web y la app. null si no hay Wrapped que mostrar, como
-- wrapped_anual: perfil bloqueado, actividad oculta o menos de 5 títulos.
CREATE OR REPLACE FUNCTION public.wrapped_historias(p_user uuid, p_anio integer, p_genero integer DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_user IS NULL OR p_anio IS NULL OR p_anio < 2000 OR p_anio > 2100 THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = p_user AND p.blocked IS NOT TRUE)
     OR NOT puede_ver_actividad(p_user)
     OR (SELECT titulos FROM wrapped_titulos_usuario(p_user, p_anio)) < 5 THEN
    RETURN NULL;
  END IF;
  RETURN wrapped_historias_calculo(p_user, p_anio, p_genero);
END;
$function$;

REVOKE ALL ON FUNCTION public.wrapped_historias_calculo(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wrapped_historias(uuid, integer, integer) TO anon, authenticated;

COMMIT;
