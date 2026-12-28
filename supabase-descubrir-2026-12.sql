-- ================================================================
-- GLYNBOX — "Descubrir" y "Rankings" de la app, contados en la base
-- Correr en: Supabase Dashboard > SQL Editor > New query
-- ANTES de publicar la web. Seguro de correr más de una vez.
-- ================================================================
--
-- `/api/community/discover` contaba en memoria, con un tope de 20.000 filas de
-- `watched`. Con 458.000 (28/12/2026) el ranking de cinéfilos y la cantidad de
-- vistas salían mal, y cada visita hacía decenas de pedidos.
--
-- Contar `watched` entero lleva cerca de 1 segundo, mucho para cada visita:
-- `descubrir_vistas` guarda el resultado y pg_cron lo actualiza cada hora. Lo
-- demás (reseñas, listas públicas, seguidores) son pocas filas y va al momento.
--
-- Privacidad, igual que antes: quien oculta su actividad (`hide_activity`) no
-- sale en cinéfilos ni en recientes, y en las otras pestañas figura con 0
-- vistas. Se mira al leer: ocultarla hace efecto enseguida.
--
-- `/api/community/leaderboards` (Rankings) tenía el mismo tope. Usa la misma
-- tabla, que además guarda las vistas de los últimos 7 y 30 días.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.descubrir_vistas (
  user_id uuid        PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  vistas  integer     NOT NULL,
  ultima  timestamptz
);
ALTER TABLE public.descubrir_vistas
  ADD COLUMN IF NOT EXISTS semana integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mes    integer NOT NULL DEFAULT 0;

-- Sólo la service role.
ALTER TABLE public.descubrir_vistas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.descubrir_vistas FROM anon, authenticated;
GRANT ALL ON public.descubrir_vistas TO service_role;

CREATE OR REPLACE FUNCTION public.descubrir_actualizar()
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- `least`: algunos teléfonos tienen el reloj adelantado.
  INSERT INTO descubrir_vistas AS d (user_id, vistas, ultima, semana, mes)
  SELECT w.user_id, count(*)::integer, max(least(w.watched_at, now())),
         (count(*) FILTER (WHERE w.watched_at >= now() - interval '7 days'))::integer,
         (count(*) FILTER (WHERE w.watched_at >= now() - interval '30 days'))::integer
    FROM watched w JOIN profiles p ON p.id = w.user_id
   GROUP BY w.user_id
  ON CONFLICT (user_id) DO UPDATE SET vistas = EXCLUDED.vistas, ultima = EXCLUDED.ultima,
                                      semana = EXCLUDED.semana, mes = EXCLUDED.mes
   WHERE (d.vistas, d.ultima, d.semana, d.mes)
         IS DISTINCT FROM (EXCLUDED.vistas, EXCLUDED.ultima, EXCLUDED.semana, EXCLUDED.mes);

  DELETE FROM descubrir_vistas d
   WHERE NOT EXISTS (SELECT 1 FROM watched w WHERE w.user_id = d.user_id);
END $$;

-- Una página de gente, ya en orden. `p_ids`: las sugerencias, que las ordena la
-- ruta; con las otras pestañas no se usa.
CREATE OR REPLACE FUNCTION public.descubrir_usuarios(
  p_tab text, p_excluidos uuid[], p_desde integer, p_cuantos integer, p_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  id uuid, username text, display_name text, avatar_url text, bio text, level integer, points integer,
  vistas integer, resenas integer, listas integer, seguidores integer
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_ids uuid[];
  v_fuera uuid[] := coalesce(p_excluidos, '{}');
  v_desde integer := greatest(coalesce(p_desde, 0), 0);
  v_cuantos integer := least(greatest(coalesce(p_cuantos, 0), 0), 100);
BEGIN
  IF p_tab = 'suggestions' THEN
    SELECT array_agg(x.uid ORDER BY x.n) INTO v_ids FROM (
      SELECT s.uid, s.n FROM unnest(p_ids) WITH ORDINALITY AS s(uid, n)
        JOIN profiles p ON p.id = s.uid
       WHERE p.username IS NOT NULL AND p.blocked IS NOT TRUE AND s.uid <> ALL (v_fuera)
       ORDER BY s.n OFFSET v_desde LIMIT v_cuantos) x;
  ELSIF p_tab = 'cinefilos' THEN
    SELECT array_agg(x.uid ORDER BY x.n DESC, x.uid) INTO v_ids FROM (
      SELECT d.user_id AS uid, d.vistas AS n FROM descubrir_vistas d
        JOIN profiles p ON p.id = d.user_id
       WHERE p.username IS NOT NULL AND p.blocked IS NOT TRUE AND p.hide_activity IS NOT TRUE
         AND d.user_id <> ALL (v_fuera)
       ORDER BY d.vistas DESC, d.user_id OFFSET v_desde LIMIT v_cuantos) x;
  ELSIF p_tab = 'top' THEN
    SELECT array_agg(x.uid ORDER BY x.n DESC, x.uid) INTO v_ids FROM (
      SELECT a.uid, sum(a.n) AS n FROM (
        SELECT r.user_id AS uid, count(*) AS n FROM reviews r GROUP BY r.user_id
        UNION ALL
        SELECT l.user_id, count(*) FROM lists l WHERE l.is_public GROUP BY l.user_id) a
        JOIN profiles p ON p.id = a.uid
       WHERE p.username IS NOT NULL AND p.blocked IS NOT TRUE AND a.uid <> ALL (v_fuera)
       GROUP BY a.uid ORDER BY sum(a.n) DESC, a.uid OFFSET v_desde LIMIT v_cuantos) x;
  ELSE
    SELECT array_agg(x.uid ORDER BY x.t DESC NULLS LAST, x.uid) INTO v_ids FROM (
      SELECT d.user_id AS uid, d.ultima AS t FROM descubrir_vistas d
        JOIN profiles p ON p.id = d.user_id
       WHERE p.username IS NOT NULL AND p.blocked IS NOT TRUE AND p.hide_activity IS NOT TRUE
         AND d.user_id <> ALL (v_fuera)
       ORDER BY d.ultima DESC NULLS LAST, d.user_id OFFSET v_desde LIMIT v_cuantos) x;
  END IF;

  RETURN QUERY
  SELECT p.id, p.username, p.display_name, p.avatar_url, p.bio, p.level, p.points,
    CASE
      WHEN p.hide_activity THEN 0
      -- El mismo número con el que se ordenó: si no, la lista parecería desordenada.
      WHEN p_tab = 'cinefilos' THEN (SELECT d.vistas FROM descubrir_vistas d WHERE d.user_id = p.id)
      ELSE (SELECT count(*)::integer FROM watched w WHERE w.user_id = p.id)
    END,
    (SELECT count(*)::integer FROM reviews r WHERE r.user_id = p.id),
    (SELECT count(*)::integer FROM lists l WHERE l.user_id = p.id AND l.is_public),
    (SELECT count(*)::integer FROM follows f WHERE f.following_id = p.id)
  FROM unnest(v_ids) WITH ORDINALITY AS o(uid, n)
  JOIN profiles p ON p.id = o.uid
  ORDER BY o.n;
END $$;

-- El ranking de una categoría y un período: los primeros `p_cuantos`, más la
-- fila de `p_usuario` con su puesto real aunque quede más abajo. En "watchers"
-- no figura quien oculta su actividad, tampoco para sí mismo.
CREATE OR REPLACE FUNCTION public.ranking_comunidad(
  p_categoria text, p_periodo text, p_usuario uuid, p_cuantos integer
)
RETURNS TABLE (puesto integer, usuario uuid, cantidad integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH corte AS (
    SELECT CASE p_periodo WHEN 'week' THEN now() - interval '7 days'
                          WHEN 'month' THEN now() - interval '30 days'
                          ELSE '-infinity'::timestamptz END AS desde
  ), cuentas AS (
    SELECT d.user_id AS uid,
           CASE p_periodo WHEN 'week' THEN d.semana WHEN 'month' THEN d.mes ELSE d.vistas END AS n
      FROM descubrir_vistas d WHERE p_categoria = 'watchers'
    UNION ALL
    SELECT r.user_id, count(*)::integer FROM reviews r, corte
     WHERE p_categoria = 'reviewers' AND r.created_at >= corte.desde GROUP BY r.user_id
    UNION ALL
    SELECT l.user_id, count(*)::integer FROM lists l, corte
     WHERE p_categoria = 'listmakers' AND l.is_public AND l.created_at >= corte.desde GROUP BY l.user_id
  ), orden AS (
    SELECT row_number() OVER (ORDER BY c.n DESC, c.uid)::integer AS puesto, c.uid, c.n
      FROM cuentas c JOIN profiles p ON p.id = c.uid
     WHERE c.n > 0 AND p.blocked IS NOT TRUE
       AND (p_categoria <> 'watchers' OR p.hide_activity IS NOT TRUE)
  )
  SELECT o.puesto, o.uid, o.n FROM orden o
   WHERE o.puesto <= p_cuantos OR o.uid = p_usuario
   ORDER BY o.puesto;
$$;

REVOKE ALL ON FUNCTION public.ranking_comunidad(text, text, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ranking_comunidad(text, text, uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION public.descubrir_actualizar(),
  public.descubrir_usuarios(text, uuid[], integer, integer, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.descubrir_actualizar(),
  public.descubrir_usuarios(text, uuid[], integer, integer, uuid[]) TO service_role;

-- La primera carga, y después cada hora.
SELECT public.descubrir_actualizar();
SELECT cron.schedule('glynbox-descubrir', '28 * * * *', 'SELECT public.descubrir_actualizar()');
