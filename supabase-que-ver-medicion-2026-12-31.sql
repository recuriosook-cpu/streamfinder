-- ════════════════════════════════════════════════════════════════════════════
-- GLYNBOX — La medición del inicio, también para la pestaña "Qué ver". 31/12/2026.
-- Va DESPUÉS de supabase-inicio-medicion-2026-12-31.sql y ANTES de publicar la
-- web que lo usa. Se puede correr más de una vez.
--
-- PARA VER LOS NÚMEROS:
--   SELECT * FROM que_ver_resumen;                      los últimos 30 días
--   SELECT * FROM que_ver_informe(current_date - 6, current_date);   otras fechas
--
-- Secciones: recomendador, deslizar, plataformas y descubrir. Van a las mismas
-- tablas del inicio, con `pantalla` = 'que_ver'. `inicio_resumen`,
-- `inicio_informe` e `inicio_titulos` siguen contando sólo el inicio.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.inicio_visitas ADD COLUMN IF NOT EXISTS pantalla text NOT NULL DEFAULT 'inicio';
ALTER TABLE public.inicio_toques  ADD COLUMN IF NOT EXISTS pantalla text NOT NULL DEFAULT 'inicio';
ALTER TABLE public.inicio_fichas  ADD COLUMN IF NOT EXISTS pantalla text NOT NULL DEFAULT 'inicio';

-- La de antes más `pantalla`, que si no viene es el inicio: así sigue andando la
-- web ya publicada mientras se publica la nueva.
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
      pantalla text, visita uuid, a text, u uuid, sistema text, version text,
      vistas jsonb, hasta text, hasta_posicion smallint, titulos text[])
    WHERE t.u IS NULL OR t.u <> ALL (v_propias)
  LOOP
    INSERT INTO inicio_visitas AS v
      (pantalla, visita, anon_id, user_id, sistema, version, vistas, hasta, hasta_posicion, titulos)
    VALUES (coalesce(x.pantalla, 'inicio'), x.visita, x.a, x.u, x.sistema, x.version, x.vistas, x.hasta, x.hasta_posicion, x.titulos)
    ON CONFLICT (visita) DO UPDATE SET
      user_id = coalesce(excluded.user_id, v.user_id),
      vistas = v.vistas || excluded.vistas,
      -- Dos lotes pueden llegar cruzados: se queda con el que bajó más.
      hasta = CASE WHEN coalesce(excluded.hasta_posicion, 0) >= coalesce(v.hasta_posicion, 0)
                   THEN excluded.hasta ELSE v.hasta END,
      hasta_posicion = greatest(v.hasta_posicion, excluded.hasta_posicion),
      titulos = ARRAY(SELECT DISTINCT unnest(v.titulos || excluded.titulos))
    WHERE v.anon_id = excluded.anon_id AND v.pantalla = excluded.pantalla;
  END LOOP;

  INSERT INTO inicio_toques (pantalla, visita, anon_id, user_id, seccion, posicion, destino, lugar)
  SELECT coalesce(pantalla, 'inicio'), visita, a, u, seccion, posicion, destino, lugar
  FROM jsonb_to_recordset(coalesce(p_lote->'toques', '[]')) AS t(
    pantalla text, visita uuid, a text, u uuid, seccion text, posicion smallint, destino text, lugar smallint)
  WHERE u IS NULL OR u <> ALL (v_propias);

  INSERT INTO inicio_fichas (pantalla, visita, anon_id, user_id, seccion, posicion, media_type, media_id)
  SELECT coalesce(pantalla, 'inicio'), visita, a, u, seccion, posicion, media_type, media_id
  FROM jsonb_to_recordset(coalesce(p_lote->'fichas', '[]')) AS t(
    pantalla text, visita uuid, a text, u uuid, seccion text, posicion smallint, media_type text, media_id integer)
  WHERE u IS NULL OR u <> ALL (v_propias);
END;
$$;

-- El informe por sección de una pantalla. Las columnas, explicadas en el SQL
-- del inicio. Días argentinos, incluidos.
CREATE OR REPLACE FUNCTION public.pantalla_informe(p_pantalla text, p_desde date, p_hasta date)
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
  vis AS (SELECT i.* FROM inicio_visitas i, rango WHERE i.pantalla = p_pantalla AND i.creada >= de AND i.creada < a),
  v AS (
    SELECT e.key AS seccion, count(*) AS vistas, count(DISTINCT vis.anon_id) AS personas,
           avg(e.value::int) AS posicion
    FROM vis, jsonb_each_text(vis.vistas) e GROUP BY 1
  ),
  t AS (
    SELECT i.seccion, count(*) AS toques, count(DISTINCT i.anon_id) AS personas,
           count(DISTINCT i.visita) AS visitas
    FROM inicio_toques i, rango WHERE i.pantalla = p_pantalla AND i.creado >= de AND i.creado < a GROUP BY 1
  ),
  f AS (
    SELECT i.seccion, count(*) AS fichas
    FROM inicio_fichas i, rango WHERE i.pantalla = p_pantalla AND i.creada >= de AND i.creada < a GROUP BY 1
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

CREATE OR REPLACE FUNCTION public.inicio_informe(p_desde date, p_hasta date)
RETURNS TABLE (
  seccion text, posicion numeric, visitas bigint, vistas bigint, pct_vista numeric,
  personas_vieron bigint, toques bigint, personas_tocaron bigint, pct_toque numeric,
  fichas bigint, terminaron_aca bigint
)
LANGUAGE sql STABLE
SET search_path TO 'public'
AS $$ SELECT * FROM pantalla_informe('inicio', p_desde, p_hasta) $$;

CREATE OR REPLACE FUNCTION public.que_ver_informe(p_desde date, p_hasta date)
RETURNS TABLE (
  seccion text, posicion numeric, visitas bigint, vistas bigint, pct_vista numeric,
  personas_vieron bigint, toques bigint, personas_tocaron bigint, pct_toque numeric,
  fichas bigint, terminaron_aca bigint
)
LANGUAGE sql STABLE
SET search_path TO 'public'
AS $$ SELECT * FROM pantalla_informe('que_ver', p_desde, p_hasta) $$;

CREATE OR REPLACE VIEW public.que_ver_resumen WITH (security_invoker = true) AS
  SELECT * FROM public.que_ver_informe(
    (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - 29,
    (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date);

REVOKE ALL ON public.que_ver_resumen FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.que_ver_resumen TO service_role;
REVOKE ALL ON FUNCTION public.pantalla_informe(text, date, date), public.que_ver_informe(date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pantalla_informe(text, date, date), public.que_ver_informe(date, date) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
