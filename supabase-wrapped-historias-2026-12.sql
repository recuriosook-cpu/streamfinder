-- ================================================================
-- Wrapped en historias: los datos nuevos (2026-12-02)
--
-- No cambia nada de lo que ya devuelve wrapped_anual (la app 1.0.24 y la web
-- actual siguen igual):
--
--   wrapped_vistas             suma la columna `fecha_real` al final: la última
--                              fecha en que el título se marcó o calificó a
--                              mano, o null si sólo entra por ser estreno (su
--                              fecha puede ser la de una carga masiva, de
--                              Letterboxd, de deslizar o del onboarding). Las
--                              demás columnas y qué fila gana, igual que antes.
--                              Cambiar lo que devuelve obliga a DROP + CREATE;
--                              quien la usa (wrapped_anual, wrapped_titulos_usuario,
--                              wrapped_destinatarios, wrapped_conteos_refrescar,
--                              tmdb_wrapped_faltantes) la llama por nombre y
--                              columnas, así que no se entera.
--   wrapped_historias_calculo  nueva, interna: horas reales, actor, actriz,
--                              director, mejor y peor calificada, y mes. Usa
--                              las tablas de supabase-tmdb-wrapped-2026-12.sql.
--   wrapped_historias          nueva, la que llaman la web y la app: los mismos
--                              controles que wrapped_anual (perfil no bloqueado,
--                              actividad visible, 5 títulos o más) y el cálculo.
--
-- Todo en una transacción: si algo falla, no cambia nada.
-- ================================================================

BEGIN;

DROP FUNCTION public.wrapped_vistas(integer, uuid);

CREATE OR REPLACE FUNCTION public.wrapped_vistas(p_anio integer, p_user uuid DEFAULT NULL)
 RETURNS TABLE(user_id uuid, media_type text, media_id integer, title text, poster_path text, fecha timestamp with time zone, genre_ids integer[], fecha_real timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH d AS (
    SELECT make_timestamptz(p_anio,     1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires') AS desde,
           make_timestamptz(p_anio + 1, 1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires') AS hasta,
           make_date(p_anio, 1, 1)     AS estreno_desde,
           make_date(p_anio + 1, 1, 1) AS estreno_hasta
  ),
  prof AS (
    SELECT p.id, p.onboarding_completed_at AS onb
      FROM profiles p
     WHERE p.blocked IS NOT TRUE AND (p_user IS NULL OR p.id = p_user)
  ),
  estrenos AS (
    SELECT s.media_type, s.tmdb_id FROM search_titles s, d
     WHERE s.release_date >= d.estreno_desde AND s.release_date < d.estreno_hasta
  ),
  w AS (
    SELECT w.user_id, w.media_type, w.media_id, w.title, w.poster_path, w.watched_at, w.genre_ids, w.origen, p.onb
      FROM watched w JOIN prof p ON p.id = w.user_id, d
     WHERE w.watched_at >= d.desde AND w.watched_at < d.hasta
  ),
  -- Una carga masiva inserta todo en una transacción: misma hora exacta.
  w_lote AS (
    SELECT w.user_id, w.watched_at FROM w GROUP BY 1, 2 HAVING count(*) >= 10
  ),
  n AS (
    SELECT r.user_id, r.media_type, r.media_id, r.title, r.poster_path, r.rated_at AS fecha, p.onb
      FROM ratings r JOIN prof p ON p.id = r.user_id, d
     WHERE r.rating IS NOT NULL AND r.rated_at >= d.desde AND r.rated_at < d.hasta
    UNION ALL
    SELECT x.user_id, x.media_type, x.media_id, x.title, x.poster_path, x.created_at, p.onb
      FROM reviews x JOIN prof p ON p.id = x.user_id, d
     WHERE x.rating IS NOT NULL AND x.created_at >= d.desde AND x.created_at < d.hasta
  ),
  n_lote AS (
    SELECT n.user_id, n.fecha FROM n GROUP BY 1, 2 HAVING count(*) >= 10
  ),
  n_rafaga AS (
    SELECT n.user_id, date_trunc('minute', n.fecha) AS minuto FROM n GROUP BY 1, 2 HAVING count(*) >= 10
  ),
  -- `a_mano`: la fecha es de cuando el usuario lo marcó o calificó él mismo.
  -- Lo que entra sólo por ser estreno (regla C) puede traer la fecha de una carga.
  w2 AS (
    SELECT w.*,
           EXISTS (SELECT 1 FROM estrenos e WHERE e.media_type = w.media_type AND e.tmdb_id = w.media_id) AS estreno,
           (    (w.origen IS NULL OR (w.origen <> 'letterboxd' AND w.origen NOT LIKE 'deslizar%'))
            AND NOT EXISTS (SELECT 1 FROM w_lote l WHERE l.user_id = w.user_id AND l.watched_at = w.watched_at)
            AND NOT (w.onb IS NOT NULL
                     AND w.watched_at BETWEEN w.onb - interval '30 minutes' AND w.onb + interval '2 minutes')) AS a_mano
      FROM w
  ),
  n2 AS (
    SELECT n.*,
           EXISTS (SELECT 1 FROM estrenos e WHERE e.media_type = n.media_type AND e.tmdb_id = n.media_id) AS estreno,
           (    NOT EXISTS (SELECT 1 FROM n_lote l WHERE l.user_id = n.user_id AND l.fecha = n.fecha)
            AND NOT EXISTS (SELECT 1 FROM n_rafaga b WHERE b.user_id = n.user_id AND b.minuto = date_trunc('minute', n.fecha))
            AND NOT (n.onb IS NOT NULL
                     AND n.fecha BETWEEN n.onb - interval '30 minutes' AND n.onb + interval '2 minutes')
            AND NOT EXISTS (SELECT 1 FROM watched v
                             WHERE v.user_id = n.user_id AND v.media_id = n.media_id AND v.media_type = n.media_type
                               AND (v.origen = 'letterboxd'
                                    OR (v.origen LIKE 'deslizar%'
                                        AND abs(extract(epoch FROM v.watched_at - n.fecha)) <= 60)))) AS a_mano
      FROM n
  ),
  cand AS (
    SELECT w2.user_id, w2.media_type, w2.media_id, w2.title, w2.poster_path, w2.watched_at AS fecha, w2.genre_ids,
           w2.a_mano, 1 AS prioridad
      FROM w2 WHERE w2.estreno OR w2.a_mano
    UNION ALL
    SELECT n2.user_id, n2.media_type, n2.media_id, n2.title, n2.poster_path, n2.fecha, NULL::integer[],
           n2.a_mano, 2
      FROM n2 WHERE n2.estreno OR n2.a_mano
  )
  -- Un título una vez. Si está como vista y como calificación, gana la vista
  -- (tiene géneros). Si sólo está calificado, los géneros salen de su fila de
  -- `watched` si la hay. `fecha_real`: la última fecha del título marcada o
  -- calificada a mano, o null si sólo entra por ser estreno (puede ser la fecha
  -- de una carga). Las demás columnas y qué fila gana, igual que antes.
  SELECT DISTINCT ON (c.user_id, c.media_type, c.media_id)
         c.user_id, c.media_type, c.media_id, c.title, c.poster_path, c.fecha,
         COALESCE(c.genre_ids,
                  (SELECT v.genre_ids FROM watched v
                    WHERE v.user_id = c.user_id AND v.media_id = c.media_id AND v.media_type = c.media_type),
                  '{}'::integer[]) AS genre_ids,
         max(c.fecha) FILTER (WHERE c.a_mano) OVER (PARTITION BY c.user_id, c.media_type, c.media_id) AS fecha_real
    FROM cand c
   ORDER BY c.user_id, c.media_type, c.media_id, c.prioridad, c.fecha DESC
$function$;

-- El cálculo de lo nuevo del Wrapped en historias, sin controles: lo llama
-- wrapped_historias. Cada pantalla trae su dato o null (se saltea).
CREATE OR REPLACE FUNCTION public.wrapped_historias_calculo(p_user uuid, p_anio integer)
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
  persona_json AS (
    SELECT 'actor' AS k, jsonb_build_object('id', person_id, 'nombre', nombre, 'foto', foto, 'titulos', titulos) AS j FROM actor
    UNION ALL
    SELECT 'actriz', jsonb_build_object('id', person_id, 'nombre', nombre, 'foto', foto, 'titulos', titulos) FROM actriz
    UNION ALL
    SELECT 'director', jsonb_build_object('id', person_id, 'nombre', nombre, 'foto', foto, 'titulos', titulos) FROM director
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
    'mes',                (SELECT CASE WHEN (SELECT sum(n) FROM meses) >= 5 THEN
                             (SELECT jsonb_build_object('mes', mes, 'cantidad', n)
                                FROM meses WHERE n >= 2 ORDER BY n DESC, mes DESC LIMIT 1) END)
  )
$function$;

-- Lo que llaman la web y la app. null si no hay Wrapped que mostrar, como
-- wrapped_anual: perfil bloqueado, actividad oculta o menos de 5 títulos.
CREATE OR REPLACE FUNCTION public.wrapped_historias(p_user uuid, p_anio integer)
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
  RETURN wrapped_historias_calculo(p_user, p_anio);
END;
$function$;

REVOKE ALL ON FUNCTION public.wrapped_vistas(integer, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wrapped_historias_calculo(uuid, integer) FROM PUBLIC, anon, authenticated;
-- Como wrapped_anual: la página pública del Wrapped se ve sin sesión.
GRANT EXECUTE ON FUNCTION public.wrapped_historias(uuid, integer) TO anon, authenticated;

COMMIT;
