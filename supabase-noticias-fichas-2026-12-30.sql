-- ════════════════════════════════════════════════════════════════════════════
-- GLYNBOX — Noticias, etapa 3: el carrusel de las fichas. 30/12/2026.
-- Se puede correr más de una vez. Correr ANTES de publicar la web.
--
-- Qué películas, series y personas tienen noticias a la vista ("movie:603").
-- La web guarda esta lista y sólo consulta la base en esas fichas. Es una
-- función y no un SELECT porque la API corta en 1.000 filas sin avisar. Corre
-- con los permisos de quien llama: la RLS deja afuera borradores y programadas.
-- ════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.noticias_etiquetadas() RETURNS text[]
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT coalesce(array_agg(DISTINCT e.tipo || ':' || e.tmdb_id), '{}') FROM public.noticia_etiquetas e
$$;
REVOKE ALL ON FUNCTION public.noticias_etiquetadas() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.noticias_etiquetadas() TO anon, authenticated, service_role;

-- Volver atrás: DROP FUNCTION public.noticias_etiquetadas();
