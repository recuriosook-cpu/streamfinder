-- ================================================================
-- Datos de TMDB para el Wrapped (2026-12-02)
--
-- Reparto, director y duración de lo visto, guardados acá para no pedirle a
-- TMDB cada vez que alguien abre su Wrapped. Los llena lib/tmdb-wrapped.ts:
-- una vez con scripts/completar-tmdb-wrapped.ts y después cada hora
-- /api/cron/tmdb-wrapped (la llama pg_cron; ver el final de este archivo).
--
--   tmdb_titulos     duración de la película; en series, duración del
--                    episodio, episodios y temporadas (para estimar una
--                    temporada cuando no hay episodios marcados).
--   tmdb_personas    nombre, foto y género según TMDB (1 mujer, 2 hombre,
--                    0 sin dato, 3 no binario).
--   tmdb_creditos    los 10 primeros del reparto de cada título y, en
--                    películas, el o los directores.
--   tmdb_temporadas  duración de cada episodio de las temporadas con
--                    episodios marcados (`episodios_vistos`).
--
-- Sólo las leen funciones SECURITY DEFINER y la service role: RLS activado y
-- sin políticas, y sin permisos para anon ni authenticated.
-- ================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.tmdb_titulos (
  media_type       text        NOT NULL CHECK (media_type IN ('movie', 'tv')),
  media_id         integer     NOT NULL,
  -- false: TMDB no lo tiene. No se vuelve a pedir hasta dentro de 30 días.
  encontrado       boolean     NOT NULL,
  runtime          integer,    -- películas, en minutos
  runtime_episodio integer,    -- series, en minutos
  episodios        integer,    -- series
  temporadas       integer,    -- series, sin especiales
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (media_type, media_id)
);

CREATE TABLE IF NOT EXISTS public.tmdb_personas (
  person_id      integer     PRIMARY KEY,
  nombre         text        NOT NULL,
  genero         smallint    NOT NULL DEFAULT 0,
  foto           text,       -- profile_path de TMDB
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tmdb_creditos (
  media_type text     NOT NULL,
  media_id   integer  NOT NULL,
  rol        text     NOT NULL CHECK (rol IN ('reparto', 'director')),
  person_id  integer  NOT NULL REFERENCES public.tmdb_personas (person_id),
  orden      smallint NOT NULL,
  PRIMARY KEY (media_type, media_id, rol, person_id),
  FOREIGN KEY (media_type, media_id) REFERENCES public.tmdb_titulos (media_type, media_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tmdb_creditos_persona_idx ON public.tmdb_creditos (person_id);

CREATE TABLE IF NOT EXISTS public.tmdb_temporadas (
  serie_id       integer     NOT NULL,
  temporada      integer     NOT NULL,
  encontrado     boolean     NOT NULL,
  -- {"1": 45, "2": 52, ...}: minutos por número de episodio.
  runtimes       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (serie_id, temporada)
);

ALTER TABLE public.tmdb_titulos    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tmdb_personas   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tmdb_creditos   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tmdb_temporadas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tmdb_titulos, public.tmdb_personas, public.tmdb_creditos, public.tmdb_temporadas
  FROM anon, authenticated;

-- Títulos que hay que pedirle a TMDB: lo visto en el año (wrapped_vistas) y
-- las series con episodios marcados en el año, que no estén guardados (o que
-- TMDB no tenía hace más de 30 días). Primero los que vio más gente.
CREATE OR REPLACE FUNCTION public.tmdb_wrapped_faltantes(p_anio integer, p_limite integer DEFAULT 1000)
 RETURNS TABLE(media_type text, media_id integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH t AS (
    SELECT v.media_type, v.media_id, v.user_id FROM wrapped_vistas(p_anio) v
    UNION
    SELECT 'tv', e.serie_id, e.user_id
      FROM episodios_vistos e
     WHERE e.fecha >= make_timestamptz(p_anio,     1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires')
       AND e.fecha <  make_timestamptz(p_anio + 1, 1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires')
  )
  SELECT t.media_type, t.media_id
    FROM t
   WHERE NOT EXISTS (
     SELECT 1 FROM tmdb_titulos g
      WHERE g.media_type = t.media_type AND g.media_id = t.media_id
        AND (g.encontrado OR g.actualizado_en > now() - interval '30 days'))
   GROUP BY t.media_type, t.media_id
   ORDER BY count(*) DESC, t.media_type, t.media_id
   LIMIT p_limite
$function$;

-- Temporadas con episodios marcados en el año que no estén guardadas.
CREATE OR REPLACE FUNCTION public.tmdb_wrapped_temporadas_faltantes(p_anio integer, p_limite integer DEFAULT 500)
 RETURNS TABLE(serie_id integer, temporada integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT e.serie_id, e.temporada
    FROM episodios_vistos e
   WHERE e.fecha >= make_timestamptz(p_anio,     1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires')
     AND e.fecha <  make_timestamptz(p_anio + 1, 1, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires')
     AND NOT EXISTS (
       SELECT 1 FROM tmdb_temporadas s
        WHERE s.serie_id = e.serie_id AND s.temporada = e.temporada
          AND (s.encontrado OR s.actualizado_en > now() - interval '30 days'))
   GROUP BY e.serie_id, e.temporada
   ORDER BY count(*) DESC, e.serie_id, e.temporada
   LIMIT p_limite
$function$;

-- Guarda una tanda. Cada título reemplaza sus créditos anteriores.
--   p_titulos:    [{media_type, media_id, encontrado, runtime, runtime_episodio,
--                   episodios, temporadas,
--                   personas: [{person_id, nombre, genero, foto}],
--                   creditos: [{person_id, rol, orden}]}]
--   p_temporadas: [{serie_id, temporada, encontrado, runtimes: {"1": 45}}]
CREATE OR REPLACE FUNCTION public.tmdb_wrapped_guardar(p_titulos jsonb, p_temporadas jsonb DEFAULT '[]'::jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_n integer;
BEGIN
  INSERT INTO tmdb_titulos AS g (media_type, media_id, encontrado, runtime, runtime_episodio, episodios, temporadas, actualizado_en)
  SELECT t.media_type, t.media_id, t.encontrado, t.runtime, t.runtime_episodio, t.episodios, t.temporadas, now()
    FROM jsonb_to_recordset(COALESCE(p_titulos, '[]'::jsonb))
         AS t(media_type text, media_id integer, encontrado boolean, runtime integer,
              runtime_episodio integer, episodios integer, temporadas integer)
  ON CONFLICT (media_type, media_id) DO UPDATE
     SET encontrado = excluded.encontrado, runtime = excluded.runtime,
         runtime_episodio = excluded.runtime_episodio, episodios = excluded.episodios,
         temporadas = excluded.temporadas, actualizado_en = excluded.actualizado_en;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  INSERT INTO tmdb_personas AS p (person_id, nombre, genero, foto, actualizado_en)
  SELECT DISTINCT ON (x.person_id) x.person_id, x.nombre, COALESCE(x.genero, 0), x.foto, now()
    FROM jsonb_array_elements(COALESCE(p_titulos, '[]'::jsonb)) t,
         jsonb_to_recordset(COALESCE(t -> 'personas', '[]'::jsonb))
         AS x(person_id integer, nombre text, genero smallint, foto text)
   WHERE x.person_id IS NOT NULL AND x.nombre IS NOT NULL
   ORDER BY x.person_id
  ON CONFLICT (person_id) DO UPDATE
     SET nombre = excluded.nombre, genero = excluded.genero, foto = excluded.foto,
         actualizado_en = excluded.actualizado_en;

  DELETE FROM tmdb_creditos c
   USING jsonb_to_recordset(COALESCE(p_titulos, '[]'::jsonb)) AS t(media_type text, media_id integer)
   WHERE c.media_type = t.media_type AND c.media_id = t.media_id;

  INSERT INTO tmdb_creditos (media_type, media_id, rol, person_id, orden)
  SELECT DISTINCT ON (t ->> 'media_type', (t ->> 'media_id')::integer, x.rol, x.person_id)
         t ->> 'media_type', (t ->> 'media_id')::integer, x.rol, x.person_id, x.orden
    FROM jsonb_array_elements(COALESCE(p_titulos, '[]'::jsonb)) t,
         jsonb_to_recordset(COALESCE(t -> 'creditos', '[]'::jsonb))
         AS x(person_id integer, rol text, orden smallint)
   WHERE x.person_id IS NOT NULL
   ORDER BY t ->> 'media_type', (t ->> 'media_id')::integer, x.rol, x.person_id, x.orden;

  INSERT INTO tmdb_temporadas AS s (serie_id, temporada, encontrado, runtimes, actualizado_en)
  SELECT x.serie_id, x.temporada, x.encontrado, COALESCE(x.runtimes, '{}'::jsonb), now()
    FROM jsonb_to_recordset(COALESCE(p_temporadas, '[]'::jsonb))
         AS x(serie_id integer, temporada integer, encontrado boolean, runtimes jsonb)
  ON CONFLICT (serie_id, temporada) DO UPDATE
     SET encontrado = excluded.encontrado, runtimes = excluded.runtimes,
         actualizado_en = excluded.actualizado_en;

  RETURN v_n;
END;
$function$;

REVOKE ALL ON FUNCTION public.tmdb_wrapped_faltantes(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tmdb_wrapped_temporadas_faltantes(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tmdb_wrapped_guardar(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tmdb_wrapped_faltantes(integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.tmdb_wrapped_temporadas_faltantes(integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.tmdb_wrapped_guardar(jsonb, jsonb) TO service_role;

COMMIT;

-- ----------------------------------------------------------------
-- Cada hora, a los 25 minutos. Correr DESPUÉS de que /api/cron/tmdb-wrapped
-- esté publicada en Vercel (antes daría 404 cada hora).
-- ----------------------------------------------------------------
-- SELECT cron.schedule('glynbox-tmdb-wrapped', '25 * * * *', $$
--   SELECT net.http_get(
--     url := 'https://www.glynbox.com/api/cron/tmdb-wrapped',
--     headers := jsonb_build_object(
--       'Authorization',
--       'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'glynbox_cron_secret')
--     ),
--     timeout_milliseconds := 300000
--   );
-- $$);
