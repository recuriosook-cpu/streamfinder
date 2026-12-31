-- ════════════════════════════════════════════════════════════════════════════
-- GLYNBOX — El inicio nuevo de la app. 31/12/2026.
-- Va ANTES de publicar la web y la versión que lo usan. Se puede correr más de
-- una vez.
--
--   1. carrusel_fijada: la tarjeta fijada del carrusel (/admin/inicio).
--   2. tarjetas_cerradas: "no me la muestres más", guardado en la cuenta.
--   3. inicio_titulos: "Recomendado para vos" ahora se mide como 'para-vos'.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Una sola a la vez. La app la lee directo y sólo ve la vigente: vencida o
--    borrada, el carrusel vuelve a las 5 de siempre sin tocar nada.
CREATE TABLE IF NOT EXISTS public.carrusel_fijada (
  id             smallint    PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  media_type     text        NOT NULL CHECK (media_type IN ('movie', 'tv')),
  tmdb_id        integer     NOT NULL CHECK (tmdb_id > 0),
  -- Por idioma: {"es": {"etiqueta": "Estreno", "fecha": "En cines el 11 de febrero"}}.
  -- En los idiomas que falten la app no la muestra.
  textos         jsonb       NOT NULL CHECK (textos ? 'es'),
  -- Hasta este momento, sin incluirlo.
  hasta          timestamptz NOT NULL,
  actualizada_en timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.carrusel_fijada ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.carrusel_fijada FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.carrusel_fijada TO anon, authenticated;
GRANT ALL ON public.carrusel_fijada TO service_role;
DROP POLICY IF EXISTS "La vigente la ve cualquiera" ON public.carrusel_fijada;
CREATE POLICY "La vigente la ve cualquiera" ON public.carrusel_fijada
  FOR SELECT TO anon, authenticated USING (hasta > now());

-- 2. Cada uno ve y anota sólo las suyas. No está en `profiles`, que es pública.
CREATE TABLE IF NOT EXISTS public.tarjetas_cerradas (
  user_id    uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tarjeta    text        NOT NULL CHECK (tarjeta IN ('completar-perfil')),
  cerrada_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tarjeta)
);

ALTER TABLE public.tarjetas_cerradas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tarjetas_cerradas FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.tarjetas_cerradas TO authenticated;
GRANT ALL ON public.tarjetas_cerradas TO service_role;
DROP POLICY IF EXISTS "Cada uno ve las suyas" ON public.tarjetas_cerradas;
CREATE POLICY "Cada uno ve las suyas" ON public.tarjetas_cerradas
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Cada uno anota las suyas" ON public.tarjetas_cerradas;
CREATE POLICY "Cada uno anota las suyas" ON public.tarjetas_cerradas
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));

-- 3. La misma vista, con el nombre nuevo de la sección.
CREATE OR REPLACE VIEW public.inicio_titulos WITH (security_invoker = true) AS
  WITH v AS (
    SELECT titulo, count(*) AS vistas
    FROM public.inicio_visitas, unnest(titulos) AS titulo
    WHERE creada >= now() - interval '30 days' GROUP BY 1
  ),
  t AS (
    SELECT destino AS titulo, count(*) AS toques, round(avg(lugar), 1) AS lugar_promedio
    FROM public.inicio_toques
    WHERE creado >= now() - interval '30 days' AND seccion IN ('para-vos', 'recomendado') AND destino ~ '^(movie|tv):'
    GROUP BY 1
  )
  SELECT titulo, coalesce(v.vistas, 0) AS vistas, coalesce(t.toques, 0) AS toques, t.lugar_promedio
  FROM v FULL JOIN t USING (titulo)
  ORDER BY toques DESC, vistas DESC;

COMMIT;

NOTIFY pgrst, 'reload schema';
