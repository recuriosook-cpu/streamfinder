-- ================================================================
-- Wrapped para todos (2026-11-29)
--
-- Antes: había Wrapped con 5 o más VISTAS en el año (sin contar Letterboxd,
-- "deslizar" ni el onboarding): 574 usuarios el 29/11.
--
-- Ahora: con 5 o más TÍTULOS distintos que en el año se vieron, se
-- calificaron (ratings, o reseñas con puntaje) o se agregaron a "Ver
-- después". Las vistas siguen con las mismas exclusiones
-- (`wrapped_vista_cuenta`), porque su fecha no es cuándo se vio; una
-- calificación o un "Ver después" sí tienen la fecha real de cuando se
-- hizo. Medido el 29/11: ~10.700 usuarios.
--
-- Cambia:
--   wrapped_titulos_usuario  nueva: los tres conteos de un usuario y año.
--   wrapped_anual            el umbral, `total` (sin Wrapped) son los
--                            títulos, y suma `titulos`, `calificados` y
--                            `agregados`. Puntaje promedio y favoritas
--                            también toman lo calificado en el año aunque no
--                            esté marcado como visto. El "top %" sólo sale
--                            con 5 vistas o más.
--   wrapped_destinatarios    la misma regla (aviso push del 1/12).
--   mi_wrapped               nueva: el @ del usuario con sesión si tiene
--                            Wrapped ese año (cartel del inicio), o NULL.
--
-- Correr entero en el SQL Editor de Supabase.
-- ================================================================

CREATE OR REPLACE FUNCTION public.wrapped_titulos_usuario(
  p_user uuid, p_anio integer,
  OUT titulos integer, OUT calificados integer, OUT agregados integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH d AS (
    SELECT make_timestamptz(p_anio,     1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires') AS desde,
           make_timestamptz(p_anio + 1, 1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires') AS hasta,
           (SELECT onboarding_completed_at FROM profiles WHERE id = p_user) AS onboarding
  ),
  vistas AS (
    SELECT w.media_type, w.media_id FROM watched w, d
     WHERE w.user_id = p_user AND w.watched_at >= d.desde AND w.watched_at < d.hasta
       AND wrapped_vista_cuenta(w.origen, w.watched_at, d.onboarding)
  ),
  notas AS (
    SELECT r.media_type, r.media_id FROM ratings r, d
     WHERE r.user_id = p_user AND r.rated_at >= d.desde AND r.rated_at < d.hasta AND r.rating IS NOT NULL
    UNION
    SELECT x.media_type, x.media_id FROM reviews x, d
     WHERE x.user_id = p_user AND x.created_at >= d.desde AND x.created_at < d.hasta AND x.rating IS NOT NULL
  ),
  lista AS (
    SELECT l.media_type, l.media_id FROM watchlist l, d
     WHERE l.user_id = p_user AND l.added_at >= d.desde AND l.added_at < d.hasta
  )
  SELECT (SELECT count(*) FROM (SELECT * FROM vistas UNION SELECT * FROM notas UNION SELECT * FROM lista) t)::integer,
         (SELECT count(*) FROM notas)::integer,
         (SELECT count(DISTINCT (media_type, media_id)) FROM lista)::integer
$$;

REVOKE ALL ON FUNCTION public.wrapped_titulos_usuario(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wrapped_titulos_usuario(uuid, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.wrapped_anual(p_user uuid, p_anio integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_desde       timestamptz;
  v_hasta       timestamptz;
  v_pais        text;
  v_plataformas integer[];
  v_onboarding  timestamptz;
  v_peliculas   integer;
  v_series      integer;
  v_total       integer;
  v_cuentas     record;
  v_res         jsonb;
BEGIN
  IF p_user IS NULL OR p_anio IS NULL OR p_anio < 2000 OR p_anio > 2100 THEN
    RETURN NULL;
  END IF;

  SELECT upper(p.country), p.onboarding_completed_at,
         ARRAY(SELECT DISTINCT wrapped_plataforma_canonica(x::integer)
               FROM unnest(p.favorite_platforms) x WHERE x ~ '^\d{1,9}$')
    INTO v_pais, v_onboarding, v_plataformas
    FROM profiles p
   WHERE p.id = p_user AND p.blocked IS NOT TRUE;
  IF NOT FOUND OR NOT puede_ver_actividad(p_user) THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_cuentas FROM wrapped_titulos_usuario(p_user, p_anio);
  IF v_cuentas.titulos < 5 THEN
    RETURN jsonb_build_object('anio', p_anio, 'hay_wrapped', false, 'total', v_cuentas.titulos);
  END IF;

  v_desde := make_timestamptz(p_anio,     1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires');
  v_hasta := make_timestamptz(p_anio + 1, 1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires');

  SELECT count(*) FILTER (WHERE w.media_type = 'movie'),
         count(*) FILTER (WHERE w.media_type = 'tv')
    INTO v_peliculas, v_series
    FROM watched w
   WHERE w.user_id = p_user
     AND w.watched_at >= v_desde AND w.watched_at < v_hasta
     AND wrapped_vista_cuenta(w.origen, w.watched_at, v_onboarding);
  v_total := v_peliculas + v_series;

  WITH vistas AS (
    SELECT w.media_type, w.media_id, w.title, w.poster_path, w.watched_at, w.genre_ids
      FROM watched w
     WHERE w.user_id = p_user
       AND w.watched_at >= v_desde AND w.watched_at < v_hasta
       AND wrapped_vista_cuenta(w.origen, w.watched_at, v_onboarding)
  ),
  -- Lo visto en el año con su puntaje (de cuando sea) y lo calificado en el
  -- año aunque no esté marcado como visto; un título una sola vez.
  notas AS (
    SELECT DISTINCT ON (t.media_type, t.media_id) t.media_type, t.media_id, t.title, t.poster_path, t.fecha, t.puntaje
      FROM (
        SELECT v.media_type, v.media_id, v.title, v.poster_path, v.watched_at AS fecha,
               COALESCE(r.rating, rv.rating) AS puntaje
          FROM vistas v
          LEFT JOIN ratings r
            ON r.user_id = p_user AND r.media_id = v.media_id AND r.media_type = v.media_type
          LEFT JOIN LATERAL (
            SELECT x.rating FROM reviews x
             WHERE x.user_id = p_user AND x.media_id = v.media_id AND x.media_type = v.media_type
               AND x.rating IS NOT NULL
             ORDER BY x.updated_at DESC NULLS LAST LIMIT 1
          ) rv ON r.rating IS NULL
        UNION ALL
        SELECT r.media_type, r.media_id, r.title, r.poster_path, r.rated_at, r.rating
          FROM ratings r
         WHERE r.user_id = p_user AND r.rated_at >= v_desde AND r.rated_at < v_hasta AND r.rating IS NOT NULL
        UNION ALL
        SELECT x.media_type, x.media_id, x.title, x.poster_path, x.created_at, x.rating
          FROM reviews x
         WHERE x.user_id = p_user AND x.created_at >= v_desde AND x.created_at < v_hasta AND x.rating IS NOT NULL
      ) t
     ORDER BY t.media_type, t.media_id, (t.puntaje IS NULL), t.fecha DESC
  ),
  minutos_peliculas AS (
    SELECT COALESCE(sum(COALESCE(
             (SELECT max(f.runtime) FROM favorites f
               WHERE f.media_type = 'movie' AND f.media_id = v.media_id AND f.runtime > 0),
             110)), 0) AS m
      FROM vistas v WHERE v.media_type = 'movie'
  ),
  episodios AS (
    SELECT count(*) AS n FROM episodios_vistos e
     WHERE e.user_id = p_user AND e.fecha >= v_desde AND e.fecha < v_hasta
  ),
  genero AS (
    SELECT CASE
             WHEN v_total > 0
              AND (SELECT count(*) FROM vistas WHERE cardinality(genre_ids) > 0) >= 0.6 * v_total
             THEN (SELECT g FROM vistas, unnest(genre_ids) g
                    GROUP BY g ORDER BY count(*) DESC, max(watched_at) DESC LIMIT 1)
           END AS id
  ),
  disp AS (
    SELECT v.media_type, v.media_id, d.proveedores
      FROM vistas v
      JOIN disponibilidad d
        ON d.media_type = v.media_type AND d.media_id = v.media_id AND d.pais = v_pais
  ),
  plataforma AS (
    SELECT c.prov AS id, count(DISTINCT (d.media_type, d.media_id)) AS titulos
      FROM disp d
      CROSS JOIN LATERAL (SELECT DISTINCT wrapped_plataforma_canonica(x) AS prov FROM unnest(d.proveedores) x) c
     WHERE c.prov = ANY (v_plataformas)
     GROUP BY c.prov
     -- Empate: la que el usuario puso primero en su perfil.
     ORDER BY titulos DESC, array_position(v_plataformas, c.prov)
     LIMIT 1
  ),
  cuentas AS (
    SELECT w.user_id, count(*) AS n
      FROM watched w
      JOIN profiles p ON p.id = w.user_id AND p.blocked IS NOT TRUE
     WHERE v_total >= 5
       AND w.watched_at >= v_desde AND w.watched_at < v_hasta
       AND wrapped_vista_cuenta(w.origen, w.watched_at, p.onboarding_completed_at)
     GROUP BY w.user_id
  ),
  top AS (
    SELECT count(*) AS usuarios,
           count(*) FILTER (WHERE n >= v_total) AS iguales_o_mas
      FROM cuentas
  )
  SELECT jsonb_build_object(
    'anio',              p_anio,
    'hay_wrapped',       true,
    'total',             v_total,
    'titulos',           v_cuentas.titulos,
    'calificados',       v_cuentas.calificados,
    'agregados',         v_cuentas.agregados,
    'peliculas',         v_peliculas,
    'series',            v_series,
    'minutos_peliculas', (SELECT m FROM minutos_peliculas),
    'episodios',         (SELECT n FROM episodios),
    'horas',             round(((SELECT m FROM minutos_peliculas) + 45 * (SELECT n FROM episodios)) / 60.0),
    'genero_id',         (SELECT id FROM genero),
    'plataforma_id',     CASE
                           WHEN v_total > 0 AND v_pais IS NOT NULL AND cardinality(v_plataformas) > 0
                            AND (SELECT count(*) FROM disp) >= 0.5 * v_total
                            AND (SELECT titulos FROM plataforma) >= 3
                           THEN (SELECT id FROM plataforma)
                         END,
    'plataforma_titulos', (SELECT titulos FROM plataforma),
    'puntaje_promedio',  (SELECT CASE WHEN count(puntaje) >= 3 THEN round(avg(puntaje), 1) END FROM notas),
    'puntajes',          (SELECT count(puntaje) FROM notas),
    'top_pct',           (SELECT CASE WHEN v_total >= 5 AND usuarios >= 10
                                      THEN GREATEST(1, ceil(100.0 * iguales_o_mas / usuarios))::integer
                                 END FROM top),
    'usuarios_del_anio', (SELECT usuarios FROM top),
    'favoritas',         COALESCE((
                           SELECT jsonb_agg(jsonb_build_object(
                                    'media_type', f.media_type, 'media_id', f.media_id,
                                    'titulo', f.title, 'poster_path', f.poster_path, 'puntaje', f.puntaje)
                                  ORDER BY f.puntaje DESC, f.fecha DESC)
                             FROM (SELECT * FROM notas WHERE puntaje IS NOT NULL
                                    ORDER BY puntaje DESC, fecha DESC LIMIT 4) f
                         ), '[]'::jsonb)
  ) INTO v_res;

  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.wrapped_anual(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wrapped_anual(uuid, integer) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.wrapped_destinatarios(p_anio integer)
RETURNS TABLE (user_id uuid, username text, total integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH d AS (
    SELECT make_timestamptz(p_anio,     1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires') AS desde,
           make_timestamptz(p_anio + 1, 1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires') AS hasta
  ),
  t AS (
    SELECT w.user_id, w.media_type, w.media_id
      FROM watched w JOIN profiles p ON p.id = w.user_id, d
     WHERE w.watched_at >= d.desde AND w.watched_at < d.hasta
       AND wrapped_vista_cuenta(w.origen, w.watched_at, p.onboarding_completed_at)
    UNION
    SELECT r.user_id, r.media_type, r.media_id FROM ratings r, d
     WHERE r.rated_at >= d.desde AND r.rated_at < d.hasta AND r.rating IS NOT NULL
    UNION
    SELECT x.user_id, x.media_type, x.media_id FROM reviews x, d
     WHERE x.created_at >= d.desde AND x.created_at < d.hasta AND x.rating IS NOT NULL
    UNION
    SELECT l.user_id, l.media_type, l.media_id FROM watchlist l, d
     WHERE l.added_at >= d.desde AND l.added_at < d.hasta
  )
  SELECT p.id, p.username, count(*)::integer
    FROM t
    JOIN profiles p ON p.id = t.user_id
   WHERE p.blocked IS NOT TRUE
     AND p.hide_activity IS NOT TRUE
     AND p.username IS NOT NULL
   GROUP BY p.id, p.username
  HAVING count(*) >= 5
$$;

REVOKE ALL ON FUNCTION public.wrapped_destinatarios(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wrapped_destinatarios(integer) TO service_role;

-- El cartel del inicio: el @ de quien tiene la sesión si su Wrapped de ese
-- año se puede ver (mismas condiciones que `wrapped_anual`), si no NULL.
CREATE OR REPLACE FUNCTION public.mi_wrapped(p_anio integer)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.username
    FROM profiles p
   WHERE p.id = auth.uid()
     AND p.blocked IS NOT TRUE
     AND p.hide_activity IS NOT TRUE
     AND p.username IS NOT NULL
     AND p_anio BETWEEN 2000 AND 2100
     AND (SELECT titulos FROM wrapped_titulos_usuario(p.id, p_anio)) >= 5
$$;

REVOKE ALL ON FUNCTION public.mi_wrapped(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mi_wrapped(integer) TO authenticated;

-- ----------------------------------------------------------------
-- VERIFICAR (solo lectura):
--   SELECT count(*) FROM wrapped_destinatarios(2026);   -- ~10.700
--   SELECT wrapped_anual((SELECT id FROM profiles WHERE username = 'TU_USUARIO'), 2026);
-- ----------------------------------------------------------------
