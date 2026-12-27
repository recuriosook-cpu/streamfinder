-- ================================================================
-- GLYNBOX — Estrenos de la semana por plataforma y país, y la revisión
-- diaria de "llegó a tus plataformas" en tandas
-- Correr en: Supabase (proyecto de GLYNBOX). Seguro de correr más de una vez.
-- No borra datos. CORRER ANTES DEL DEPLOY del código que lo usa.
-- Los dos trabajos de pg_cron están aparte, en supabase-estrenos-crons-2026-12.sql:
-- van DESPUÉS del deploy.
-- ================================================================
--
-- TMDB dice dónde está un título hoy, no desde cuándo. Para saber qué llegó
-- esta semana se guarda una foto diaria del catálogo entero de cada
-- plataforma y país (`catalogo_foto`) y se anota lo que hoy está y ayer no
-- (`catalogo_llegadas`). Lo escribe `/api/cron/catalogo` (`lib/catalogo.ts`) y
-- lo leen `/estrenos` y sus páginas (`lib/estrenos.ts`).

-- ----------------------------------------------------------------
-- 1. LA FOTO Y LAS LLEGADAS
-- ----------------------------------------------------------------

-- Una fila por plataforma, país y tipo (92 filas). `ids` es el catálogo
-- entero: un array de enteros pesa ~4 bytes por título, alrededor de 1 MB
-- en total. `ausentes` es {id: día en que faltó}: lo que se fue hace poco. Si
-- vuelve, no cuenta como llegada (TMDB a veces pierde un título unos días).
CREATE TABLE IF NOT EXISTS public.catalogo_foto (
  plataforma  TEXT NOT NULL,
  pais        TEXT NOT NULL CHECK (pais ~ '^[A-Z]{2}$'),
  media_type  TEXT NOT NULL CHECK (media_type IN ('movie', 'tv')),
  ids         INTEGER[] NOT NULL,
  total       INTEGER NOT NULL,
  ausentes    JSONB NOT NULL DEFAULT '{}',
  -- Días argentinos. `primera` es la foto inicial, sin llegadas: no había con
  -- qué comparar. La primera semana completa es la de `primera` + 7.
  primera     DATE NOT NULL,
  dia         DATE NOT NULL,
  tomada_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (plataforma, pais, media_type)
);

CREATE TABLE IF NOT EXISTS public.catalogo_llegadas (
  plataforma  TEXT NOT NULL,
  pais        TEXT NOT NULL,
  media_type  TEXT NOT NULL CHECK (media_type IN ('movie', 'tv')),
  media_id    INTEGER NOT NULL,
  dia         DATE NOT NULL,
  titulo      TEXT NOT NULL,
  poster_path TEXT NOT NULL,
  -- Estreno original de la película o primera emisión de la serie.
  fecha       DATE NOT NULL,
  popularidad REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (plataforma, pais, dia, media_type, media_id)
);

ALTER TABLE public.catalogo_foto     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogo_llegadas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.catalogo_foto, public.catalogo_llegadas FROM anon, authenticated;
GRANT ALL ON public.catalogo_foto, public.catalogo_llegadas TO service_role;

-- La semana de una página: los 7 días que terminan en la última foto. Sólo lo
-- que sigue estando en el catálogo, una vez por título, con lo de Glynbox.
CREATE OR REPLACE FUNCTION public.estrenos_pagina(p_plataforma TEXT, p_pais TEXT)
RETURNS JSONB
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH f AS (
    SELECT media_type, ids, primera, dia FROM catalogo_foto
     WHERE plataforma = p_plataforma AND pais = p_pais
  ),
  r AS (SELECT max(primera) AS primera, max(dia) AS hasta, min(dia) AS al_dia, count(*) AS partes FROM f),
  l AS (
    SELECT DISTINCT ON (c.media_type, c.media_id) c.*
      FROM catalogo_llegadas c
      JOIN f ON f.media_type = c.media_type AND c.media_id = ANY (f.ids)
     CROSS JOIN r
     WHERE c.plataforma = p_plataforma AND c.pais = p_pais
       AND c.dia > r.hasta - 7 AND c.dia <= r.hasta
     ORDER BY c.media_type, c.media_id, c.dia DESC
  )
  SELECT jsonb_build_object(
    'primera', r.primera, 'hasta', r.hasta, 'al_dia', r.al_dia, 'partes', r.partes,
    'titulos', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'tipo', l.media_type, 'id', l.media_id, 'dia', l.dia, 'titulo', l.titulo,
               'poster', l.poster_path, 'fecha', l.fecha,
               'notas', coalesce(g.notas, 0), 'promedio', g.promedio,
               'ver_despues', coalesce(g.ver_despues, 0))
             ORDER BY l.fecha DESC, l.popularidad DESC, l.media_id)
        FROM l LEFT JOIN ficha_glynbox g USING (media_type, media_id)), '[]'::jsonb))
    FROM r
$$;

-- Todas las páginas con cuántos títulos tienen: el índice y el sitemap.
CREATE OR REPLACE FUNCTION public.estrenos_indice()
RETURNS JSONB
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH r AS (
    SELECT plataforma, pais, max(primera) AS primera, max(dia) AS hasta, min(dia) AS al_dia, count(*) AS partes
      FROM catalogo_foto GROUP BY 1, 2
  ),
  n AS (
    SELECT c.plataforma, c.pais, count(DISTINCT (c.media_type, c.media_id)) AS titulos
      FROM catalogo_llegadas c
      JOIN r USING (plataforma, pais)
      JOIN catalogo_foto f ON f.plataforma = c.plataforma AND f.pais = c.pais
                          AND f.media_type = c.media_type AND c.media_id = ANY (f.ids)
     WHERE c.dia > r.hasta - 7 AND c.dia <= r.hasta
     GROUP BY 1, 2
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'plataforma', r.plataforma, 'pais', r.pais, 'primera', r.primera, 'hasta', r.hasta,
           'al_dia', r.al_dia, 'partes', r.partes, 'titulos', coalesce(n.titulos, 0))), '[]'::jsonb)
    FROM r LEFT JOIN n USING (plataforma, pais)
$$;

-- ----------------------------------------------------------------
-- 2. "LLEGÓ A TUS PLATAFORMAS", EN TANDAS
-- ----------------------------------------------------------------
--
-- Hasta diciembre de 2026 el cron de las 9 miraba hasta 1.500 títulos de una
-- vez. Con 13.000 en la lista cada uno se revisaba cada 14 días, y la mitad
-- del cupo se la llevaban siempre los mismos ~730: el orden miraba la foto
-- más vieja del título aunque fuera de un país que ya no le importa a nadie.
-- Ahora `/api/cron/disponibilidad` revisa una tanda por hora, sólo por los
-- países de los interesados, y lo que llegó espera acá hasta las 9.

CREATE TABLE IF NOT EXISTS public.disponibilidad_pendientes (
  user_id    UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'tv')),
  media_id   INTEGER NOT NULL,
  novedad    JSONB NOT NULL,
  creada_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, media_type, media_id)
);
ALTER TABLE public.disponibilidad_pendientes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.disponibilidad_pendientes FROM anon, authenticated;
GRANT ALL ON public.disponibilidad_pendientes TO service_role;

-- A quién le importa cada título: lo tiene en "Ver después" o es de un famoso
-- que sigue estrenado en los últimos 540 días. Sólo gente con plataformas y
-- sin el aviso apagado; sin lo que ya vio ni lo que ya se le avisó.
CREATE OR REPLACE VIEW public.disponibilidad_intereses
WITH (security_invoker = true) AS
WITH gente AS (
  SELECT id, favorite_platforms,
         CASE WHEN country ~ '^[A-Z]{2}$' THEN country ELSE 'AR' END AS pais
    FROM profiles
   WHERE coalesce(cardinality(favorite_platforms), 0) > 0
     AND coalesce(notification_preferences ->> 'disponibilidad', 'true') <> 'false'
),
i AS (
  SELECT w.media_type, w.media_id, w.user_id, 'watchlist'::text AS motivo,
         NULL::text AS persona, NULL::text AS rol, nullif(trim(w.title), '') AS titulo_es, NULL::text AS titulo_en
    FROM watchlist w
   WHERE w.media_type IN ('movie', 'tv')
  UNION ALL
  SELECT c.media_type, c.media_id, s.user_id, 'famoso', f.nombre, c.rol, c.titulo_es, c.titulo_en
    FROM followed_actors s
    JOIN famosos_creditos c ON c.person_id = s.actor_id
    JOIN famosos f ON f.person_id = s.actor_id
   WHERE c.fecha BETWEEN (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - 540
                     AND (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date
)
SELECT i.*, g.pais, g.favorite_platforms
  FROM i JOIN gente g ON g.id = i.user_id
 WHERE NOT EXISTS (SELECT 1 FROM watched v
                    WHERE v.user_id = i.user_id AND v.media_id = i.media_id AND v.media_type = i.media_type)
   AND NOT EXISTS (SELECT 1 FROM avisos_disponibilidad a
                    WHERE a.user_id = i.user_id AND a.media_id = i.media_id AND a.media_type = i.media_type);
REVOKE ALL ON public.disponibilidad_intereses FROM anon, authenticated;
GRANT SELECT ON public.disponibilidad_intereses TO service_role;

-- Los que hace más que no se miran, primero los nunca mirados. `fotos` es
-- {país: proveedores de la vez anterior, o null si es la primera}. No repite
-- lo mirado hace menos de `p_horas`.
CREATE OR REPLACE FUNCTION public.disponibilidad_por_mirar(p_limite INTEGER, p_horas INTEGER DEFAULT 20)
RETURNS JSONB
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH v AS (SELECT DISTINCT media_type, media_id, pais FROM disponibilidad_intereses),
  t AS (
    SELECT v.media_type, v.media_id,
           jsonb_object_agg(v.pais, to_jsonb(d.proveedores)) AS fotos,
           min(coalesce(d.revisado_en, '-infinity')) AS ultima
      FROM v LEFT JOIN disponibilidad d USING (media_type, media_id, pais)
     GROUP BY 1, 2
    HAVING min(coalesce(d.revisado_en, '-infinity')) < now() - make_interval(hours => p_horas)
     ORDER BY ultima, v.media_id
     LIMIT p_limite
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('tipo', media_type, 'id', media_id, 'fotos', fotos) ORDER BY ultima, media_id), '[]'::jsonb) FROM t
$$;

-- La gente de los títulos que llegaron. p_titulos: [{"tipo": "movie", "id": 603}, …]
CREATE OR REPLACE FUNCTION public.disponibilidad_interesados(p_titulos JSONB)
RETURNS JSONB
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb)
    FROM jsonb_to_recordset(p_titulos) AS t(tipo text, id integer)
    JOIN disponibilidad_intereses i ON i.media_type = t.tipo AND i.media_id = t.id
$$;

-- ----------------------------------------------------------------
-- 3. PERMISOS: sólo el servidor
-- ----------------------------------------------------------------
REVOKE ALL ON FUNCTION public.estrenos_pagina(text, text)               FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.estrenos_indice()                         FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.disponibilidad_por_mirar(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.disponibilidad_interesados(jsonb)         FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.estrenos_pagina(text, text)               TO service_role;
GRANT EXECUTE ON FUNCTION public.estrenos_indice()                         TO service_role;
GRANT EXECUTE ON FUNCTION public.disponibilidad_por_mirar(integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.disponibilidad_interesados(jsonb)         TO service_role;

NOTIFY pgrst, 'reload schema';
