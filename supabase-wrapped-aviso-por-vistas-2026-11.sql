-- ================================================================
-- Aviso del Wrapped por tandas (2026-11-29)
--
--   wrapped_destinatarios    suma la columna `vistas`: las vistas del año
--                            que cuentan para el Wrapped, contadas igual
--                            que `total` en wrapped_anual (filas de
--                            watched con wrapped_vista_cuenta).
--
-- El aviso automático del 1/12 (lib/wrapped-aviso.ts) va sólo a quien tiene
-- `vistas >= 5`; al resto lo manda a mano el panel (/admin/recomendaciones).
-- Cambia el tipo de salida, por eso DROP + CREATE (no lo usa nadie más que
-- lib/wrapped-aviso.ts, que pide columnas por nombre).
--
-- Correr entero en el SQL Editor de Supabase.
-- ================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.wrapped_destinatarios(integer);

CREATE FUNCTION public.wrapped_destinatarios(p_anio integer)
RETURNS TABLE (user_id uuid, username text, total integer, vistas integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH d AS (
    SELECT make_timestamptz(p_anio,     1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires') AS desde,
           make_timestamptz(p_anio + 1, 1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires') AS hasta
  ),
  v AS (
    SELECT w.user_id, w.media_type, w.media_id
      FROM watched w JOIN profiles p ON p.id = w.user_id, d
     WHERE w.watched_at >= d.desde AND w.watched_at < d.hasta
       AND wrapped_vista_cuenta(w.origen, w.watched_at, p.onboarding_completed_at)
  ),
  -- Como `total` de wrapped_anual: cada fila de watched, sin juntar repetidas.
  nv AS (
    SELECT v.user_id, count(*)::integer AS n FROM v GROUP BY v.user_id
  ),
  t AS (
    SELECT v.user_id, v.media_type, v.media_id FROM v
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
  SELECT p.id, p.username, count(*)::integer, COALESCE(max(nv.n), 0)
    FROM t
    JOIN profiles p ON p.id = t.user_id
    LEFT JOIN nv ON nv.user_id = p.id
   WHERE p.blocked IS NOT TRUE
     AND p.hide_activity IS NOT TRUE
     AND p.username IS NOT NULL
   GROUP BY p.id, p.username
  HAVING count(*) >= 5
$$;

REVOKE ALL ON FUNCTION public.wrapped_destinatarios(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wrapped_destinatarios(integer) TO service_role;

COMMIT;

-- ----------------------------------------------------------------
-- VERIFICAR (por REST con service role; la CLI --read-only no puede llamarla):
--   wrapped_destinatarios(2026) con vistas >= 5   -- el aviso del 1/12
--   wrapped_destinatarios(2026) con vistas < 5    -- el envío a mano
-- ----------------------------------------------------------------
