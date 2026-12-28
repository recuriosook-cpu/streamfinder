-- ============================================================================
-- ficha_glynbox: lo propio de Glynbox de cada película y serie, precalculado.
--
-- Una fila por título con actividad. La leen la ficha (nota, reseñas, Ver
-- después, listas: lib/ficha-datos.ts) y los sitemaps (lib/sitemap.ts), que
-- decide con estos números qué fichas se indexan (`indexable` en
-- lib/ficha-indexable.ts).
--
-- Por qué precalculado: la base es Nano (426 MB de RAM). La nota "real" cruza
-- ratings (340 mil filas) con profiles y watched; hacerlo en cada ficha, o
-- recorrer ratings entera para el sitemap (como hacía fichasConActividad), es
-- carga que la base no tiene de sobra. El recálculo entero tarda ~1 s.
--
-- Calificaciones reales: se excluyen
--   · las del onboarding: 4 estrellas puestas hasta 5 minutos después de
--     profiles.onboarding_completed_at (TASTE_RATING = 4, un toque por póster);
--   · las del modo deslizar: 2 o 4 estrellas ("No me gustó" / "Me gustó") de
--     un título que el usuario marcó visto con watched.origen 'deslizar%'.
-- Medido el 2026-12-14: 169.119 del onboarding, 97.496 del modo deslizar y
-- 73.699 reales (con una distribución normal de 0,5 a 5). Interstellar: 9.265
-- calificaciones con promedio 4,01 (8.992 eran 4 justo); reales, 409 con 4,45.
-- Publicar la otra como nota en Google (aggregateRating) sería engañoso.
--
-- OJO: la función vigente está en supabase-indexar-lo-propio-2026-12-28.sql (agrega
-- `resenas_propias`). No volver a correr este archivo.
--
-- La aplica Fer en el SQL Editor (o con la CLI, con su permiso). Idempotente.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ficha_glynbox (
  media_type       text        NOT NULL CHECK (media_type IN ('movie', 'tv')),
  media_id         integer     NOT NULL,
  notas            integer     NOT NULL DEFAULT 0,   -- calificaciones reales
  promedio         numeric(4,3),                     -- de las reales (0,5 a 5)
  dist             jsonb       NOT NULL DEFAULT '{}',-- {"1": n, …, "5": n}, estrella redondeada
  resenas          integer     NOT NULL DEFAULT 0,   -- reseñas con texto
  resenas_en       integer     NOT NULL DEFAULT 0,   -- con traducción al inglés (body_en)
  recomendaciones  integer     NOT NULL DEFAULT 0,   -- de creadores (creator_recommendations)
  ver_despues      integer     NOT NULL DEFAULT 0,   -- filas de watchlist
  vistas           integer     NOT NULL DEFAULT 0,   -- filas de watched
  listas_total     integer     NOT NULL DEFAULT 0,   -- listas públicas que la tienen
  listas           jsonb       NOT NULL DEFAULT '[]',-- hasta 6: [{id, titulo, usuario, items}]
  ultima_actividad timestamptz,                      -- lastmod del sitemap
  actualizado      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (media_type, media_id)
);

-- Sin índices extra: son ~19 mil filas y el sitemap las filtra con un recorrido.

ALTER TABLE public.ficha_glynbox ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ficha_glynbox_lectura ON public.ficha_glynbox;
-- Son números agregados y listas que ya son públicas: los lee cualquiera.
CREATE POLICY ficha_glynbox_lectura ON public.ficha_glynbox FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON public.ficha_glynbox TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.ficha_glynbox FROM anon, authenticated;


CREATE OR REPLACE FUNCTION public.ficha_glynbox_recalcular()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
           count(*) FILTER (WHERE length(btrim(coalesce(body_en, ''))) > 0)::int AS resenas_en,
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
         coalesce(rs.resenas, 0) AS resenas, coalesce(rs.resenas_en, 0) AS resenas_en,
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
  INSERT INTO ficha_glynbox AS f (media_type, media_id, notas, promedio, dist, resenas, resenas_en,
                                  recomendaciones, ver_despues, vistas, listas_total, listas, ultima_actividad, actualizado)
  SELECT media_type, media_id, notas, promedio, dist, resenas, resenas_en,
         recomendaciones, ver_despues, vistas, listas_total, listas, ultima_actividad, now()
  FROM _fg
  ON CONFLICT (media_type, media_id) DO UPDATE SET
    notas = EXCLUDED.notas, promedio = EXCLUDED.promedio, dist = EXCLUDED.dist,
    resenas = EXCLUDED.resenas, resenas_en = EXCLUDED.resenas_en,
    recomendaciones = EXCLUDED.recomendaciones, ver_despues = EXCLUDED.ver_despues,
    vistas = EXCLUDED.vistas, listas_total = EXCLUDED.listas_total, listas = EXCLUDED.listas,
    ultima_actividad = EXCLUDED.ultima_actividad, actualizado = now()
  WHERE (f.notas, f.promedio, f.dist, f.resenas, f.resenas_en, f.recomendaciones, f.ver_despues,
         f.vistas, f.listas_total, f.listas, f.ultima_actividad)
        IS DISTINCT FROM
        (EXCLUDED.notas, EXCLUDED.promedio, EXCLUDED.dist, EXCLUDED.resenas, EXCLUDED.resenas_en,
         EXCLUDED.recomendaciones, EXCLUDED.ver_despues, EXCLUDED.vistas, EXCLUDED.listas_total,
         EXCLUDED.listas, EXCLUDED.ultima_actividad);

  DELETE FROM ficha_glynbox f
  WHERE NOT EXISTS (SELECT 1 FROM _fg g WHERE g.media_type = f.media_type AND g.media_id = f.media_id);

  SELECT count(*) INTO n FROM _fg;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.ficha_glynbox_recalcular() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ficha_glynbox_recalcular() TO service_role;

-- Cada 6 horas a las :50 (libre: los demás crons van a :00, :05, :10, :15,
-- :20, :25, :30, :40 y :45). La ficha queda 24 h en la CDN igual.
SELECT cron.unschedule('glynbox-ficha-glynbox')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'glynbox-ficha-glynbox');
SELECT cron.schedule('glynbox-ficha-glynbox', '50 */6 * * *', $$SELECT public.ficha_glynbox_recalcular()$$);

-- La primera carga.
SELECT public.ficha_glynbox_recalcular();
