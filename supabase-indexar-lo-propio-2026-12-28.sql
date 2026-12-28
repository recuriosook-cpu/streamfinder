-- ============================================================================
-- Indexar sólo lo escrito en Glynbox.
--
-- `ficha_glynbox.resenas_propias`: reseñas con texto que no vienen de
-- Letterboxd (`reviews.origen`). Con esto decide lib/ficha-indexable.ts: las
-- estrellas solas y las reseñas importadas dejan de alcanzar. El 28/12/2026,
-- de 4.436 fichas indexables en castellano, 977 tenían una reseña propia.
--
-- Va ANTES del deploy: la web pide la columna nueva. Idempotente. La función es
-- la de supabase-ficha-glynbox-2026-12.sql más esa columna; vale ésta.
-- ============================================================================

BEGIN;

ALTER TABLE public.ficha_glynbox ADD COLUMN IF NOT EXISTS resenas_propias integer NOT NULL DEFAULT 0;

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
           -- Escritas en Glynbox: las importadas de Letterboxd ya están publicadas allá.
           count(*) FILTER (WHERE length(btrim(coalesce(body, ''))) > 0
                              AND origen IS DISTINCT FROM 'letterboxd')::int AS resenas_propias,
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
         coalesce(rs.resenas, 0) AS resenas, coalesce(rs.resenas_propias, 0) AS resenas_propias,
         coalesce(rs.resenas_en, 0) AS resenas_en,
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
  INSERT INTO ficha_glynbox AS f (media_type, media_id, notas, promedio, dist, resenas, resenas_propias, resenas_en,
                                  recomendaciones, ver_despues, vistas, listas_total, listas, ultima_actividad, actualizado)
  SELECT media_type, media_id, notas, promedio, dist, resenas, resenas_propias, resenas_en,
         recomendaciones, ver_despues, vistas, listas_total, listas, ultima_actividad, now()
  FROM _fg
  ON CONFLICT (media_type, media_id) DO UPDATE SET
    notas = EXCLUDED.notas, promedio = EXCLUDED.promedio, dist = EXCLUDED.dist,
    resenas = EXCLUDED.resenas, resenas_propias = EXCLUDED.resenas_propias, resenas_en = EXCLUDED.resenas_en,
    recomendaciones = EXCLUDED.recomendaciones, ver_despues = EXCLUDED.ver_despues,
    vistas = EXCLUDED.vistas, listas_total = EXCLUDED.listas_total, listas = EXCLUDED.listas,
    ultima_actividad = EXCLUDED.ultima_actividad, actualizado = now()
  WHERE (f.notas, f.promedio, f.dist, f.resenas, f.resenas_propias, f.resenas_en, f.recomendaciones, f.ver_despues,
         f.vistas, f.listas_total, f.listas, f.ultima_actividad)
        IS DISTINCT FROM
        (EXCLUDED.notas, EXCLUDED.promedio, EXCLUDED.dist, EXCLUDED.resenas, EXCLUDED.resenas_propias, EXCLUDED.resenas_en,
         EXCLUDED.recomendaciones, EXCLUDED.ver_despues, EXCLUDED.vistas, EXCLUDED.listas_total,
         EXCLUDED.listas, EXCLUDED.ultima_actividad);

  DELETE FROM ficha_glynbox f
  WHERE NOT EXISTS (SELECT 1 FROM _fg g WHERE g.media_type = f.media_type AND g.media_id = f.media_id);

  SELECT count(*) INTO n FROM _fg;
  RETURN n;
END;
$$;

SELECT public.ficha_glynbox_recalcular();

COMMIT;
