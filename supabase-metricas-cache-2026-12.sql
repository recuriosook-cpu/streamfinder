-- ════════════════════════════════════════════════════════════════════════════
-- Retención y origen de visitas: un cron por bloque, cada hora — 22/12/2026
--
-- Los bloques de retención (por semana y por día) y "De dónde vienen las
-- visitas web" de /admin/metricas a veces salían "Todavía no hay suficientes
-- datos" o "No se pudieron traer los datos". Medido en cron.job_run_details:
--
--   · glynbox-panel-lento (`45 7-19/3`) falló 36 de 70 veces en 14 días con
--     "canceling statement due to statement timeout". Cada corrida de pg_cron
--     es UNA sentencia y la base la corta a los 2 minutos; la retención entera
--     tarda ~120 s (comportamiento 49 s, cohortes 34 s, embudo 30 s). Y un
--     statement timeout no lo atrapa el `EXCEPTION WHEN OTHERS` de cada clave:
--     se deshace la corrida completa, también lo que ya había calculado.
--   · glynbox-panel-rapido falló 5 veces igual (14/12 en origen-visitas:30).
--   · Con la fila vencida, la ruta del panel calculaba en vivo, se cortaba por
--     tiempo (8 s de la service role) y mostraba el cartel vacío.
--
-- Lo que hace este archivo:
--   0. retencion_comportamiento(): sola tampoco entraba en los 2 minutos (se
--      cortó al probarla el 22/12). Hacía 8 subconsultas por cada alta de
--      los últimos 90 días (~20.000 altas, ~180.000 búsquedas); ahora agrega
--      con joins. Mismo resultado (comparado con p_dias = 14, idéntico) y con
--      90 días pasa de más de 120 s a ~2 s.
--   1. admin_panel_precalcular(p_grupo) con grupos nuevos, uno por bloque
--      pesado, para que cada uno tenga sus propios 2 minutos y la falla de
--      uno no se lleve puestos a los demás. 'lento' sigue andando (corre
--      toda la retención junta) para correrlo a mano.
--   2. Los crons: retención cada hora en tres corridas y origen de visitas
--      en la suya. Se apaga glynbox-panel-lento.
--
-- Del lado de la app (lib/admin-precalculado.ts, SIEMPRE_CACHE) estos bloques
-- leen siempre la última fila buena y muestran a qué hora se calculó: si una
-- corrida falla, queda la anterior.
--
-- Minutos ocupados antes de esto: :00 push, :05 ráfagas, :10 rápido (~1,5
-- min), :15 wrapped, :20 limpieza (diaria), :25 tmdb, :30 usuarios, :40
-- traducción, :45 lento, :50 ficha (cada 6 h). Libres: :13, :35, :55.
--
-- Se puede correr entero y más de una vez. No toca datos.
-- ════════════════════════════════════════════════════════════════════════════


-- ── 0. Qué hicieron distinto los que volvieron, en una pasada ─────────────
-- Mismo contrato que la de supabase-analytics-retencion.sql: altas de los
-- últimos p_dias con al menos 7 días cumplidos, sus primeros 7 días, y
-- "volvió" = aparece en algún día de analytics_dia_instalacion posterior al
-- del alta (días de Argentina).

CREATE OR REPLACE FUNCTION public.retencion_comportamiento(p_dias integer DEFAULT 90)
RETURNS TABLE(grupo text, usuarios bigint, paginas_promedio numeric, sesiones_promedio numeric,
              calificaciones_promedio numeric, watchlist_promedio numeric, resenas_promedio numeric,
              favoritos_promedio numeric, onboarding_completo_pct numeric)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  WITH medicion AS (
    SELECT min(primer_evento) AS desde FROM analytics_dia_instalacion
  ),
  altas AS (
    SELECT u.id, u.created_at, u.created_at + interval '7 day' AS corte,
           (u.created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS dia_alta
      FROM public.usuarios_alta u, medicion m
     WHERE u.created_at >= now() - make_interval(days => GREATEST(p_dias, 1))
       AND u.created_at <= now() - interval '7 day'
       AND u.created_at >= m.desde
  ),
  ses AS (
    SELECT a.id, sum(s.paginas) AS paginas, count(*) AS sesiones
      FROM altas a JOIN analytics_sesion s ON s.user_id = a.id AND s.inicio < a.corte
     GROUP BY a.id
  ),
  volvio AS (
    SELECT DISTINCT a.id
      FROM analytics_dia_instalacion b
      CROSS JOIN LATERAL unnest(b.usuarios) AS x(uid)
      JOIN altas a ON a.id = x.uid
     WHERE b.dia > a.dia_alta
  ),
  -- Cada acción en su propia agregación: juntarlas en un solo JOIN
  -- multiplicaría las filas entre sí.
  ra AS (SELECT a.id, count(*) AS n FROM altas a JOIN public.ratings r
           ON r.user_id = a.id AND r.rated_at >= a.created_at AND r.rated_at < a.corte GROUP BY a.id),
  wl AS (SELECT a.id, count(*) AS n FROM altas a JOIN public.watchlist w
           ON w.user_id = a.id AND w.added_at >= a.created_at AND w.added_at < a.corte GROUP BY a.id),
  rv AS (SELECT a.id, count(*) AS n FROM altas a JOIN public.reviews r
           ON r.user_id = a.id AND r.created_at >= a.created_at AND r.created_at < a.corte GROUP BY a.id),
  fa AS (SELECT a.id, count(*) AS n FROM altas a JOIN public.favorites f
           ON f.user_id = a.id AND f.created_at >= a.created_at AND f.created_at < a.corte GROUP BY a.id),
  por_usuario AS (
    SELECT (v.id IS NOT NULL) AS volvio,
           coalesce(ses.paginas, 0)::int AS paginas,
           coalesce(ses.sesiones, 0)::int AS sesiones,
           coalesce(ra.n, 0)::int AS calificaciones,
           coalesce(wl.n, 0)::int AS watchlist,
           coalesce(rv.n, 0)::int AS resenas,
           coalesce(fa.n, 0)::int AS favoritos,
           (p.onboarding_completed_at IS NOT NULL) AS onboarding_ok
      FROM altas a
      LEFT JOIN ses ON ses.id = a.id
      LEFT JOIN volvio v ON v.id = a.id
      LEFT JOIN ra ON ra.id = a.id
      LEFT JOIN wl ON wl.id = a.id
      LEFT JOIN rv ON rv.id = a.id
      LEFT JOIN fa ON fa.id = a.id
      LEFT JOIN public.profiles p ON p.id = a.id
  )
  SELECT
    CASE WHEN volvio THEN 'volvio' ELSE 'no_volvio' END::text,
    count(*)::bigint,
    round(avg(paginas)::numeric, 1),
    round(avg(sesiones)::numeric, 2),
    round(avg(calificaciones)::numeric, 2),
    round(avg(watchlist)::numeric, 2),
    round(avg(resenas)::numeric, 2),
    round(avg(favoritos)::numeric, 2),
    round(100.0 * count(*) FILTER (WHERE onboarding_ok) / NULLIF(count(*), 0), 1)
  FROM por_usuario
  GROUP BY 1;
$function$;


-- ── 1. El precálculo, por grupos ──────────────────────────────────────────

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
         'SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]'') FROM public.retencion_comportamiento(90) x')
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


-- ── 2. Los crons ───────────────────────────────────────────────────────────
-- Con el mismo nombre, cron.schedule reemplaza al anterior.

SELECT cron.unschedule('glynbox-panel-lento')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'glynbox-panel-lento');

SELECT cron.schedule('glynbox-panel-origen', '13 * * * *',
  $$SELECT public.admin_panel_precalcular('origen')$$);
SELECT cron.schedule('glynbox-panel-retencion', '35 * * * *',
  $$SELECT public.admin_panel_precalcular('retencion')$$);
SELECT cron.schedule('glynbox-panel-retencion-embudo', '45 * * * *',
  $$SELECT public.admin_panel_precalcular('retencion_embudo')$$);
SELECT cron.schedule('glynbox-panel-retencion-comportamiento', '55 * * * *',
  $$SELECT public.admin_panel_precalcular('retencion_comportamiento')$$);


-- ── Para revisar ───────────────────────────────────────────────────────────
--   SELECT j.jobname, d.status, d.start_time, d.end_time - d.start_time AS duro,
--          left(d.return_message, 120)
--     FROM cron.job_run_details d JOIN cron.job j USING (jobid)
--    WHERE j.jobname LIKE 'glynbox-panel-%'
--    ORDER BY d.start_time DESC LIMIT 20;
--
--   SELECT clave, calculado_en, milisegundos FROM admin_panel_precalculado
--    WHERE clave LIKE 'retencion%' OR clave LIKE 'analytics_origen%';
--
-- Para volver atrás: correr de nuevo la versión de
-- supabase-panel-rapido-2026-11.sql de la función y
--   SELECT cron.unschedule('glynbox-panel-origen');
--   SELECT cron.unschedule('glynbox-panel-retencion');
--   SELECT cron.unschedule('glynbox-panel-retencion-embudo');
--   SELECT cron.unschedule('glynbox-panel-retencion-comportamiento');
--   SELECT cron.schedule('glynbox-panel-lento', '45 7-19/3 * * *',
--     $$SELECT public.admin_panel_precalcular('lento')$$);
