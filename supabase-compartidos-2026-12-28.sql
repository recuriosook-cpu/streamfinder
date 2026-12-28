-- ════════════════════════════════════════════════════════════════════════════
-- GLYNBOX — Compartidos: toques en "Compartir", visitas desde links
-- compartidos y registros que trajeron (28/12/2026)
-- Correr ENTERO en Supabase (proyecto de GLYNBOX) ANTES de publicar la web.
-- Seguro de correr más de una vez: no borra ni cambia datos.
-- ════════════════════════════════════════════════════════════════════════════
--
-- 1. Tres tablas chicas, que no toca la limpieza nocturna de analytics_events:
--      compartidos            una fila por toque en "Compartir"
--      compartidos_visitas    una por visita que entró con ?s=...
--      compartidos_registros  una por cuenta nueva que llegó por un link
-- 2. compartidos_registrar(lote): lo llama /api/track, con la service role.
-- 3. compartidos_marcar_bots(): saca lo que se detectó como bot más tarde.
-- 4. admin_compartidos(): el bloque de /admin/metricas.
-- 5. admin_panel_precalcular: la de producción del 28/12 (igual a la de
--    supabase-metricas-cache-2026-12.sql) más el grupo 'compartidos'.
-- 6. El cron, a las :18 de cada hora (minuto libre, después de ráfagas :05).
--
-- Todo en una transacción: si algo falla, no cambia nada.

BEGIN;

-- ── 1. Tablas ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.compartidos (
  -- Lo inventa el navegador al tocar: el aviso de qué red eligió llega después
  -- con el mismo id y completa la fila en vez de sumar otra.
  id          uuid PRIMARY KEY,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  tipo        text NOT NULL,
  contenido   text,
  -- Quien compartió. Si borra la cuenta, se van sus toques con ella.
  user_id     uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  anon_id     text NOT NULL,
  session_id  text NOT NULL,
  -- Vacío: tocó "Compartir" y no eligió nada. Puede elegir más de una.
  redes       text[] NOT NULL DEFAULT '{}',
  propio      boolean NOT NULL DEFAULT false,
  es_bot      boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS compartidos_creado_idx ON public.compartidos (creado_en);
CREATE INDEX IF NOT EXISTS compartidos_user_idx ON public.compartidos (user_id);

CREATE TABLE IF NOT EXISTS public.compartidos_visitas (
  session_id  text NOT NULL,
  ruta        text NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  red         text NOT NULL,
  -- De quién era el link. NULL: lo compartió alguien sin cuenta.
  de          uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  anon_id     text NOT NULL,
  -- Si quien entró ya tenía la sesión iniciada.
  con_cuenta  boolean NOT NULL DEFAULT false,
  propio      boolean NOT NULL DEFAULT false,
  es_bot      boolean NOT NULL DEFAULT false,
  -- Recargar la página no cuenta otra visita.
  PRIMARY KEY (session_id, ruta)
);
CREATE INDEX IF NOT EXISTS compartidos_visitas_creado_idx ON public.compartidos_visitas (creado_en);
CREATE INDEX IF NOT EXISTS compartidos_visitas_anon_idx ON public.compartidos_visitas (anon_id);
CREATE INDEX IF NOT EXISTS compartidos_visitas_de_idx ON public.compartidos_visitas (de);

CREATE TABLE IF NOT EXISTS public.compartidos_registros (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- La cuenta nueva. Una sola vez cada una.
  user_id     uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  red         text NOT NULL,
  ruta        text NOT NULL,
  de          uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  propio      boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS compartidos_registros_creado_idx ON public.compartidos_registros (creado_en);
CREATE INDEX IF NOT EXISTS compartidos_registros_de_idx ON public.compartidos_registros (de);

-- Sólo el servidor: dicen quién compartió qué.
ALTER TABLE public.compartidos           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compartidos_visitas   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compartidos_registros ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.compartidos, public.compartidos_visitas, public.compartidos_registros FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.compartidos, public.compartidos_visitas, public.compartidos_registros TO service_role;

-- ── 2. Anotar un lote ─────────────────────────────────────────────────────
-- { "toques":  [{ id, tipo, contenido, u, a, s, red, propio }],
--   "visitas": [{ red, de, ruta, u, a, s, propio }],
--   "altas":   [{ u, a, propio }] }
-- u = usuario, a = anon_id, s = session_id. Los nombres ya vienen validados
-- por /api/track (lib/compartir-datos.ts).

CREATE OR REPLACE FUNCTION public.compartidos_registrar(p_lote jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- El toque y la red que eligió pueden venir en el mismo lote: se juntan
  -- antes, porque un upsert no puede tocar dos veces la misma fila.
  INSERT INTO compartidos AS c (id, tipo, contenido, user_id, anon_id, session_id, redes, propio)
  SELECT t.id, min(t.tipo), min(t.contenido), (array_agg(p.id) FILTER (WHERE p.id IS NOT NULL))[1],
         min(t.a), min(t.s),
         coalesce(array_agg(DISTINCT t.red) FILTER (WHERE t.red IS NOT NULL), '{}'),
         bool_or(coalesce(t.propio, false))
    FROM jsonb_to_recordset(coalesce(p_lote->'toques', '[]'))
           AS t(id uuid, tipo text, contenido text, u uuid, a text, s text, red text, propio boolean)
    LEFT JOIN profiles p ON p.id = t.u
   GROUP BY t.id
   ORDER BY t.id
  ON CONFLICT (id) DO UPDATE SET
    redes   = (SELECT coalesce(array_agg(DISTINCT r), '{}') FROM unnest(c.redes || excluded.redes) r),
    user_id = coalesce(c.user_id, excluded.user_id)
  -- El id sólo lo conoce el navegador que lo inventó.
  WHERE c.anon_id = excluded.anon_id;

  -- Abrir el link propio no es una visita que trajo.
  INSERT INTO compartidos_visitas (session_id, ruta, red, de, anon_id, con_cuenta, propio)
  SELECT DISTINCT ON (v.s, v.ruta) v.s, v.ruta, v.red, p.id, v.a, v.u IS NOT NULL, coalesce(v.propio, false)
    FROM jsonb_to_recordset(coalesce(p_lote->'visitas', '[]'))
           AS v(red text, de uuid, ruta text, u uuid, a text, s text, propio boolean)
    LEFT JOIN profiles p ON p.id = v.de
   WHERE v.de IS DISTINCT FROM v.u OR v.de IS NULL
   ORDER BY v.s, v.ruta
  ON CONFLICT DO NOTHING;

  -- La cuenta nueva se une con la visita por el navegador (anon_id): la
  -- primera de los últimos 7 días, prefiriendo una que diga de quién era. Que
  -- la cuenta sea nueva lo dice auth.users y no el navegador.
  INSERT INTO compartidos_registros (user_id, red, ruta, de, propio)
  SELECT DISTINCT ON (u.id) u.id, v.red, v.ruta, v.de, coalesce(x.propio, false) OR v.propio
    FROM jsonb_to_recordset(coalesce(p_lote->'altas', '[]')) AS x(u uuid, a text, propio boolean)
    JOIN auth.users u ON u.id = x.u AND u.created_at > now() - interval '7 days'
    JOIN profiles pr ON pr.id = u.id
    JOIN compartidos_visitas v ON v.anon_id = x.a
     AND NOT v.es_bot
     AND v.de IS DISTINCT FROM u.id
     AND v.creado_en BETWEEN u.created_at - interval '7 days' AND u.created_at
   ORDER BY u.id, (v.de IS NULL), v.creado_en
  ON CONFLICT DO NOTHING;
END;
$$;

-- ── 3. Bots detectados tarde ──────────────────────────────────────────────
-- /api/track ya descarta los que reconoce al llegar. Las ráfagas se marcan
-- después (analytics_marcar_rafagas, :05) y los eventos de bots se borran a
-- los 3 días: por eso queda anotado acá.

CREATE OR REPLACE FUNCTION public.compartidos_marcar_bots()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE compartidos_visitas v SET es_bot = true
   WHERE NOT v.es_bot AND v.creado_en > now() - interval '1 day'
     AND EXISTS (SELECT 1 FROM analytics_events e
                  WHERE e.is_bot = true AND e.created_at > now() - interval '1 day'
                    AND e.session_id = v.session_id);
  UPDATE compartidos c SET es_bot = true
   WHERE NOT c.es_bot AND c.creado_en > now() - interval '1 day'
     AND EXISTS (SELECT 1 FROM analytics_events e
                  WHERE e.is_bot = true AND e.created_at > now() - interval '1 day'
                    AND e.session_id = c.session_id);
END;
$$;

-- ── 4. El bloque del panel ────────────────────────────────────────────────
-- Últimos 30 días en hora de Argentina, con hoy. Sin bots ni los aparatos del
-- dueño (como el resto del panel). El top 10 es desde que se mide.

CREATE OR REPLACE FUNCTION public.admin_compartidos()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH k AS (
    SELECT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS hoy,
           ((now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - 29)::timestamp
             AT TIME ZONE 'America/Argentina/Buenos_Aires' AS desde
  ),
  t AS (
    SELECT c.*, (c.creado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS dia
      FROM compartidos c, k WHERE c.creado_en >= k.desde AND NOT c.es_bot AND NOT c.propio
  ),
  v AS (
    SELECT c.*, (c.creado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS dia
      FROM compartidos_visitas c, k WHERE c.creado_en >= k.desde AND NOT c.es_bot AND NOT c.propio
  ),
  r AS (
    SELECT c.*, (c.creado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS dia
      FROM compartidos_registros c, k WHERE c.creado_en >= k.desde AND NOT c.propio
  ),
  td AS (SELECT dia, count(*) AS n FROM t GROUP BY 1),
  vd AS (SELECT dia, count(*) AS n FROM v GROUP BY 1),
  rd AS (SELECT dia, count(*) AS n FROM r GROUP BY 1),
  tr AS (SELECT x AS red, count(*) AS n FROM t, unnest(t.redes) x GROUP BY 1),
  vr AS (SELECT red, count(*) AS n FROM v GROUP BY 1),
  rr AS (SELECT red, count(*) AS n FROM r GROUP BY 1),
  top_r AS (SELECT de, count(*) AS n FROM compartidos_registros WHERE NOT propio AND de IS NOT NULL GROUP BY 1),
  top_v AS (SELECT de, count(*) AS n, count(DISTINCT anon_id) FILTER (WHERE NOT con_cuenta) AS personas
              FROM compartidos_visitas WHERE NOT es_bot AND NOT propio AND de IS NOT NULL GROUP BY 1)
  SELECT jsonb_build_object(
    'desde',    (SELECT min(creado_en) FROM compartidos),
    'toques',   (SELECT count(*) FROM t),
    'eligieron',(SELECT count(*) FROM t WHERE cardinality(redes) > 0),
    'personas', (SELECT count(DISTINCT coalesce(user_id::text, anon_id)) FROM t),
    'visitas',  (SELECT count(*) FROM v),
    'visitantes', (SELECT count(DISTINCT anon_id) FROM v),
    'registros',(SELECT count(*) FROM r),
    'dias', (SELECT jsonb_agg(jsonb_build_object('dia', g::date, 'toques', coalesce(td.n, 0),
                       'visitas', coalesce(vd.n, 0), 'registros', coalesce(rd.n, 0)) ORDER BY g)
               FROM k CROSS JOIN LATERAL generate_series(k.hoy - 29, k.hoy, interval '1 day') g
               LEFT JOIN td ON td.dia = g::date
               LEFT JOIN vd ON vd.dia = g::date
               LEFT JOIN rd ON rd.dia = g::date),
    'tipos', coalesce((SELECT jsonb_agg(jsonb_build_object('tipo', tipo, 'toques', n) ORDER BY n DESC, tipo)
               FROM (SELECT tipo, count(*) AS n FROM t GROUP BY 1) x), '[]'),
    'redes', coalesce((SELECT jsonb_agg(jsonb_build_object('red', red, 'toques', coalesce(tr.n, 0),
                       'visitas', coalesce(vr.n, 0), 'registros', coalesce(rr.n, 0))
                       ORDER BY coalesce(tr.n, 0) DESC, coalesce(vr.n, 0) DESC, red)
               FROM tr FULL JOIN vr USING (red) FULL JOIN rr USING (red)), '[]'),
    'top', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.registros DESC, x.personas DESC, x.visitas DESC, x.username)
               FROM (SELECT p.username, p.avatar_url, coalesce(top_r.n, 0) AS registros,
                            coalesce(top_v.personas, 0) AS personas, coalesce(top_v.n, 0) AS visitas
                       FROM top_v FULL JOIN top_r USING (de) JOIN profiles p ON p.id = de
                      WHERE coalesce(top_r.n, 0) > 0 OR coalesce(top_v.personas, 0) > 0
                      ORDER BY 3 DESC, 4 DESC, 5 DESC, 1 LIMIT 10) x), '[]')
  )
$$;

REVOKE ALL ON FUNCTION public.compartidos_registrar(jsonb), public.compartidos_marcar_bots(), public.admin_compartidos()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compartidos_registrar(jsonb), public.admin_compartidos() TO service_role;

-- ── 5. El precálculo ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.admin_panel_precalcular(p_grupo text)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  c        record;
  inicio   timestamptz;
  resultado jsonb;
  hoy      date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
BEGIN
  -- 0. Los resúmenes de eventos de ayer y hoy (supabase-eventos-resumen-2026-10.sql).
  IF p_grupo = 'rapido' THEN
    BEGIN
      PERFORM public.analytics_resumir(hoy - 1, hoy);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'admin_panel_precalcular analytics_resumir: %', SQLERRM;
    END;
  END IF;

  -- 0b. Lo compartido por visitas que después resultaron ser bots.
  IF p_grupo = 'compartidos' THEN
    BEGIN
      PERFORM public.compartidos_marcar_bots();
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'admin_panel_precalcular compartidos_marcar_bots: %', SQLERRM;
    END;
  END IF;

  FOR c IN
    SELECT * FROM (VALUES
      ('rapido', 'admin_resumen_actividad',
         'SELECT to_jsonb(x) FROM public.admin_resumen_actividad x'),
      ('rapido', 'admin_app_uso',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.admin_app_uso() x'),
      ('rapido', 'admin_actividad_por_hora:30',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.admin_actividad_por_hora(30) x'),
      -- La landing /descargar, desde el 23/10: con el tráfico de ese día se
      -- cortaba por tiempo y el panel lo mostraba como "ninguna sesión". Las
      -- ventanas son las de lib/metricas-ventanas.ts.
      ('rapido', 'analytics_descargar_resumen:7',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_resumen(7) x'),
      ('rapido', 'analytics_descargar_resumen:30',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_resumen(30) x'),
      ('rapido', 'analytics_descargar_dispositivos:7',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_dispositivos(7) x'),
      ('rapido', 'analytics_descargar_dispositivos:30',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_descargar_dispositivos(30) x'),
      -- "Medición de la app" e "Idioma de la app", desde el 27/10.
      ('rapido', 'admin_app_medicion',
         'SELECT public.admin_app_medicion()'),
      ('rapido', 'admin_idioma_app',
         'SELECT public.admin_idioma_app()'),
      -- Desde el 29/11 (supabase-panel-rapido-2026-11.sql): los top de
      -- siempre de Métricas y la prueba de mail.
      ('rapido', 'admin_contenido_historico',
         'SELECT public.admin_contenido_historico()'),
      ('rapido', 'mail_prueba_resultado:mail-1',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.mail_prueba_resultado(''mail-1'') x'),
      -- Desde el 22/12, de dónde vienen las visitas va en su propia corrida
      -- (~7 s): dentro de 'rapido' se perdía cada vez que el grupo entero
      -- pasaba los 2 minutos.
      ('origen', 'analytics_origen_visitas:7',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_origen_visitas(7) x'),
      ('origen', 'analytics_origen_visitas:30',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.analytics_origen_visitas(30) x'),
      -- La retención, en tres corridas de menos de un minuto cada una (antes
      -- una sola de ~120 s, justo en el tope).
      ('retencion', 'retencion_cohortes:12',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_cohortes(12) x'),
      ('retencion', 'retencion_por_dia:14',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_por_dia(14) x'),
      ('retencion', 'retencion_app_instalaciones_v2:12',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_app_instalaciones_v2(12) x'),
      ('retencion', 'retencion_sesiones_primera_semana:90',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_sesiones_primera_semana(90) x'),
      ('retencion', 'analytics_medicion',
         'SELECT to_jsonb(x) FROM public.analytics_medicion x'),
      ('retencion_embudo', 'retencion_embudo_registro_v2:90',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_embudo_registro_v2(90) x'),
      ('retencion_comportamiento', 'retencion_comportamiento:90',
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_comportamiento(90) x'),
      -- Desde el 28/12 (supabase-compartidos-2026-12-28.sql).
      ('compartidos', 'admin_compartidos',
         'SELECT public.admin_compartidos()')
    ) AS v(grupo, clave, consulta)
    WHERE v.grupo = p_grupo
       -- 'lento' es el grupo de antes: toda la retención junta, para a mano.
       OR (p_grupo = 'lento' AND v.grupo LIKE 'retencion%')
  LOOP
    BEGIN
      inicio := clock_timestamp();
      EXECUTE c.consulta INTO resultado;
      IF resultado IS NOT NULL THEN
        INSERT INTO public.admin_panel_precalculado (clave, datos, calculado_en, milisegundos)
        VALUES (c.clave, resultado, clock_timestamp(),
                (extract(epoch FROM clock_timestamp() - inicio) * 1000)::int)
        ON CONFLICT (clave) DO UPDATE
          SET datos = EXCLUDED.datos,
              calculado_en = EXCLUDED.calculado_en,
              milisegundos = EXCLUDED.milisegundos;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'admin_panel_precalcular %: %', c.clave, SQLERRM;
    END;
  END LOOP;
END
$function$;

-- ── 6. El cron y la primera corrida ───────────────────────────────────────
-- Con el mismo nombre, cron.schedule reemplaza al anterior.

SELECT cron.schedule('glynbox-panel-compartidos', '18 * * * *',
  $$SELECT public.admin_panel_precalcular('compartidos')$$);

SELECT public.admin_panel_precalcular('compartidos');

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Para revisar: tiene que devolver una fila con la hora de recién.
SELECT clave, calculado_en, milisegundos FROM public.admin_panel_precalculado
 WHERE clave = 'admin_compartidos';
