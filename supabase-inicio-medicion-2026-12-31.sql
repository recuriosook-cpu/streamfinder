-- ════════════════════════════════════════════════════════════════════════════
-- GLYNBOX — Qué se mira y qué se toca en el inicio de la app. 31/12/2026.
-- Correr ANTES de publicar la web que lo usa. Se puede correr más de una vez.
--
-- PARA VER LOS NÚMEROS:
--   SELECT * FROM inicio_resumen;                      los últimos 30 días
--   SELECT * FROM inicio_informe(current_date - 6, current_date);   otras fechas
--   SELECT * FROM inicio_titulos;                      títulos de Recomendado
--
-- Los datos crudos, que se borran a los 100 días:
--   inicio_visitas  una fila por visita: qué secciones vio (al menos 1 segundo),
--                   con su posición, y hasta cuál bajó
--   inicio_toques   una fila por toque: sección, posición y qué abrió
--   inicio_fichas   una fila por ficha abierta desde el inicio
--
-- No van a analytics_events, que borra lo masivo a los 7 días. Las anota
-- /api/track con los eventos `inicio_visita`, `inicio_toque` y `media_opened`
-- de la app; ahí se descartan los robots, y acá las dos cuentas del dueño.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE TABLE IF NOT EXISTS public.inicio_visitas (
  visita         uuid        PRIMARY KEY,
  creada         timestamptz NOT NULL DEFAULT now(),
  anon_id        text        NOT NULL,
  user_id        uuid,       -- sin FK, como analytics_events
  sistema        text,       -- android | ios
  version        text,
  vistas         jsonb       NOT NULL DEFAULT '{}',  -- {"carrusel": 1, "deslizar": 2}
  hasta          text,
  hasta_posicion smallint,
  titulos        text[]      NOT NULL DEFAULT '{}'   -- los de Recomendado: {movie:603}
);
CREATE INDEX IF NOT EXISTS inicio_visitas_creada_idx ON public.inicio_visitas (creada);

CREATE TABLE IF NOT EXISTS public.inicio_toques (
  id       bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  creado   timestamptz NOT NULL DEFAULT now(),
  visita   uuid        NOT NULL,
  anon_id  text        NOT NULL,
  user_id  uuid,
  seccion  text        NOT NULL,
  posicion smallint    NOT NULL,  -- de la sección en la pantalla, 1 = arriba
  destino  text        NOT NULL,  -- movie:603, plataforma:netflix, perfil, ver-todas…
  lugar    smallint               -- cuál de la fila, 1 = el primero
);
CREATE INDEX IF NOT EXISTS inicio_toques_creado_idx ON public.inicio_toques (creado);

CREATE TABLE IF NOT EXISTS public.inicio_fichas (
  id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  creada     timestamptz NOT NULL DEFAULT now(),
  visita     uuid        NOT NULL,
  anon_id    text        NOT NULL,
  user_id    uuid,
  seccion    text        NOT NULL,
  posicion   smallint    NOT NULL,
  media_type text        NOT NULL CHECK (media_type IN ('movie', 'tv')),
  media_id   integer     NOT NULL
);
CREATE INDEX IF NOT EXISTS inicio_fichas_creada_idx ON public.inicio_fichas (creada);

ALTER TABLE public.inicio_visitas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inicio_toques  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inicio_fichas  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inicio_visitas, public.inicio_toques, public.inicio_fichas FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inicio_visitas, public.inicio_toques, public.inicio_fichas TO service_role;

-- Anota un lote: { visitas: [...], toques: [...], fichas: [...] }, ya revisado
-- por /api/track. La misma visita llega varias veces, cada vez más completa.
CREATE OR REPLACE FUNCTION public.inicio_registrar(p_lote jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_propias uuid[] := ARRAY(SELECT id FROM profiles WHERE username IN ('Ferlageok', 'fd_lage'));
  x record;
BEGIN
  -- De a una: el mismo lote puede traer dos veces la misma visita.
  FOR x IN
    SELECT * FROM jsonb_to_recordset(coalesce(p_lote->'visitas', '[]')) AS t(
      visita uuid, a text, u uuid, sistema text, version text,
      vistas jsonb, hasta text, hasta_posicion smallint, titulos text[])
    WHERE t.u IS NULL OR t.u <> ALL (v_propias)
  LOOP
    INSERT INTO inicio_visitas AS v
      (visita, anon_id, user_id, sistema, version, vistas, hasta, hasta_posicion, titulos)
    VALUES (x.visita, x.a, x.u, x.sistema, x.version, x.vistas, x.hasta, x.hasta_posicion, x.titulos)
    ON CONFLICT (visita) DO UPDATE SET
      user_id = coalesce(excluded.user_id, v.user_id),
      vistas = v.vistas || excluded.vistas,
      -- Dos lotes pueden llegar cruzados: se queda con el que bajó más.
      hasta = CASE WHEN coalesce(excluded.hasta_posicion, 0) >= coalesce(v.hasta_posicion, 0)
                   THEN excluded.hasta ELSE v.hasta END,
      hasta_posicion = greatest(v.hasta_posicion, excluded.hasta_posicion),
      titulos = ARRAY(SELECT DISTINCT unnest(v.titulos || excluded.titulos))
    WHERE v.anon_id = excluded.anon_id;
  END LOOP;

  INSERT INTO inicio_toques (visita, anon_id, user_id, seccion, posicion, destino, lugar)
  SELECT visita, a, u, seccion, posicion, destino, lugar
  FROM jsonb_to_recordset(coalesce(p_lote->'toques', '[]')) AS t(
    visita uuid, a text, u uuid, seccion text, posicion smallint, destino text, lugar smallint)
  WHERE u IS NULL OR u <> ALL (v_propias);

  INSERT INTO inicio_fichas (visita, anon_id, user_id, seccion, posicion, media_type, media_id)
  SELECT visita, a, u, seccion, posicion, media_type, media_id
  FROM jsonb_to_recordset(coalesce(p_lote->'fichas', '[]')) AS t(
    visita uuid, a text, u uuid, seccion text, posicion smallint, media_type text, media_id integer)
  WHERE u IS NULL OR u <> ALL (v_propias);
END;
$$;

-- El informe por sección, de arriba hacia abajo. Días argentinos, incluidos.
--   visitas        todas las visitas al inicio de esas fechas
--   vistas         en cuántas se vio la sección al menos 1 segundo
--   pct_vista      vistas / visitas
--   personas_*     instalaciones distintas
--   pct_toque      de las visitas que la vieron, en cuántas la tocaron
--   terminaron_aca en cuántas visitas fue lo más abajo que se llegó
CREATE OR REPLACE FUNCTION public.inicio_informe(p_desde date, p_hasta date)
RETURNS TABLE (
  seccion text, posicion numeric, visitas bigint, vistas bigint, pct_vista numeric,
  personas_vieron bigint, toques bigint, personas_tocaron bigint, pct_toque numeric,
  fichas bigint, terminaron_aca bigint
)
LANGUAGE sql STABLE
SET search_path TO 'public'
AS $$
  WITH rango AS (
    SELECT p_desde::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AS de,
           (p_hasta + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AS a
  ),
  vis AS (SELECT i.* FROM inicio_visitas i, rango WHERE i.creada >= de AND i.creada < a),
  v AS (
    SELECT e.key AS seccion, count(*) AS vistas, count(DISTINCT vis.anon_id) AS personas,
           avg(e.value::int) AS posicion
    FROM vis, jsonb_each_text(vis.vistas) e GROUP BY 1
  ),
  t AS (
    SELECT i.seccion, count(*) AS toques, count(DISTINCT i.anon_id) AS personas,
           count(DISTINCT i.visita) AS visitas
    FROM inicio_toques i, rango WHERE i.creado >= de AND i.creado < a GROUP BY 1
  ),
  f AS (
    SELECT i.seccion, count(*) AS fichas
    FROM inicio_fichas i, rango WHERE i.creada >= de AND i.creada < a GROUP BY 1
  ),
  h AS (SELECT vis.hasta AS seccion, count(*) AS n FROM vis WHERE vis.hasta IS NOT NULL GROUP BY 1)
  SELECT v.seccion, round(v.posicion, 1), (SELECT count(*) FROM vis), v.vistas,
         round(100.0 * v.vistas / nullif((SELECT count(*) FROM vis), 0), 1),
         v.personas, coalesce(t.toques, 0), coalesce(t.personas, 0),
         round(100.0 * coalesce(t.visitas, 0) / v.vistas, 1),
         coalesce(f.fichas, 0), coalesce(h.n, 0)
  FROM v LEFT JOIN t USING (seccion) LEFT JOIN f USING (seccion) LEFT JOIN h USING (seccion)
  ORDER BY v.posicion
$$;

CREATE OR REPLACE VIEW public.inicio_resumen WITH (security_invoker = true) AS
  SELECT * FROM public.inicio_informe(
    (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - 29,
    (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date);

-- Cada título de "Recomendado para vos", en los últimos 30 días.
CREATE OR REPLACE VIEW public.inicio_titulos WITH (security_invoker = true) AS
  WITH v AS (
    SELECT titulo, count(*) AS vistas
    FROM public.inicio_visitas, unnest(titulos) AS titulo
    WHERE creada >= now() - interval '30 days' GROUP BY 1
  ),
  t AS (
    SELECT destino AS titulo, count(*) AS toques, round(avg(lugar), 1) AS lugar_promedio
    FROM public.inicio_toques
    WHERE creado >= now() - interval '30 days' AND seccion = 'recomendado' AND destino ~ '^(movie|tv):'
    GROUP BY 1
  )
  SELECT titulo, coalesce(v.vistas, 0) AS vistas, coalesce(t.toques, 0) AS toques, t.lugar_promedio
  FROM v FULL JOIN t USING (titulo)
  ORDER BY toques DESC, vistas DESC;

REVOKE ALL ON public.inicio_resumen, public.inicio_titulos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.inicio_resumen, public.inicio_titulos TO service_role;
REVOKE ALL ON FUNCTION public.inicio_registrar(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inicio_informe(date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inicio_registrar(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.inicio_informe(date, date) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- A las 4:25 de Argentina, después de `glynbox-eventos-limpiar`.
SELECT cron.unschedule('glynbox-inicio-limpiar') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'glynbox-inicio-limpiar');
SELECT cron.schedule('glynbox-inicio-limpiar', '25 7 * * *', $cron$
  DELETE FROM public.inicio_visitas WHERE creada < now() - interval '100 days';
  DELETE FROM public.inicio_toques  WHERE creado < now() - interval '100 days';
  DELETE FROM public.inicio_fichas  WHERE creada < now() - interval '100 days';
$cron$);
