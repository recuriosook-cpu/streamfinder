-- ================================================================
-- GLYNBOX — Panel de la app: "Coinciden en un X%" en el perfil de otros
-- Seguro de correr más de una vez. No cambia datos.
-- ================================================================
--
-- Una función nueva, `admin_compatibilidad()`: cuántas veces se vio el cartel
-- en los últimos 30 días (app 1.0.32) y cuántos siguieron a esa persona
-- después, con porcentaje y con "Califiquen más…". No depende de los otros
-- SQL del panel. El cartel funciona sin esto: sólo lo usa /admin/metricas.
-- ================================================================

CREATE OR REPLACE FUNCTION public.admin_compatibilidad()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
SELECT jsonb_agg(to_jsonb(x) ORDER BY x.con DESC)
  FROM (
    SELECT c.con,
           count(e.name) FILTER (WHERE e.name = 'compatibilidad_visto') AS vistas,
           count(DISTINCT e.anon_id) FILTER (WHERE e.name = 'compatibilidad_visto') AS personas,
           -- Quien ya la seguía no puede seguirla después de verlo.
           count(e.name) FILTER (WHERE e.name = 'compatibilidad_visto' AND e.props->>'ya_sigue' = 'false') AS sin_seguir,
           count(e.name) FILTER (WHERE e.name = 'compatibilidad_seguir') AS siguieron
      FROM (VALUES ('porcentaje'), ('pocas')) c(con)
      LEFT JOIN analytics_events e
        ON e.is_bot = false
       AND e.name IN ('compatibilidad_visto', 'compatibilidad_seguir')
       AND e.props->>'con' = c.con
       AND e.created_at >= now() - interval '30 days'
     GROUP BY c.con
  ) x
$function$;

REVOKE ALL ON FUNCTION public.admin_compatibilidad() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_compatibilidad() TO service_role;
