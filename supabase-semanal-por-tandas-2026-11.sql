-- ================================================================
-- GLYNBOX — "Tu resumen semanal" por tandas
-- Correr en: Supabase Dashboard > SQL Editor > New query
-- Seguro de correr más de una vez. No toca datos.
-- ================================================================
--
-- Hasta el 2026-11 la semanal se armaba y se mandaba entera en una sola
-- invocación de /api/cron/resumen-semanal (5 minutos como mucho). Con más de
-- 5.000 aparatos ya no alcanzaba: el 20/11 se cortó después de mandar y el
-- envío quedó en "Armando…" sin números; el 27/11 se cortó antes y no salió.
--
-- Ahora va de a tandas (lib/resumen-semanal.ts): cada invocación toma la
-- corrida de la semana, sigue desde donde quedó, procesa tandas de 400
-- personas y guarda por dónde iba. pg_cron la vuelve a llamar cada 5 minutos
-- los viernes de 18 a 21 de Argentina hasta que termina.
--
--   push_semanal_corridas    una fila por envío: por dónde va (cursor), los
--                            totales, los tickets de Expo que se juntan hasta
--                            el final y `ocupada_hasta`, el turno que hace
--                            que dos invocaciones nunca trabajen a la vez.
--   semanal_empezar()        la corrida de esta semana: la crea una sola vez
--                            aunque la llamen dos a la vez.
--   semanal_tomar(...)       toma el turno si está libre o venció.
--   semanal_reservar(...)    anota a quién se le manda qué. Un índice único
--                            por envío y persona: nadie recibe dos en la misma
--                            corrida, aunque una tanda se repita.
--
-- ================================================================

-- ── 1. El progreso de cada corrida ────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.push_semanal_corridas (
  envio_id      bigint      PRIMARY KEY REFERENCES public.push_envios(id) ON DELETE CASCADE,
  -- El último user_id procesado; las personas van en orden de user_id.
  cursor        text,
  revisados     integer     NOT NULL DEFAULT 0,
  tandas        integer     NOT NULL DEFAULT 0,
  -- Los contadores de ResumenCorrida, sumados tanda por tanda.
  resumen       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  -- Los tickets de Expo: pasan a push_envios.tickets al terminar, así los
  -- recibos se revisan una vez y con todos.
  tickets       jsonb       NOT NULL DEFAULT '[]'::jsonb,
  ocupada_hasta timestamptz,
  terminada_en  timestamptz,
  creada_en     timestamptz NOT NULL DEFAULT now()
);
-- Sólo la service role (RLS sin políticas).
ALTER TABLE public.push_semanal_corridas ENABLE ROW LEVEL SECURITY;

-- Nadie recibe dos semanales en la misma corrida. Verificado el 2026-11-29:
-- no hay filas repetidas por envío y persona.
CREATE UNIQUE INDEX IF NOT EXISTS push_semanal_enviados_envio_usuario_key
  ON public.push_semanal_enviados (envio_id, user_id)
  WHERE envio_id IS NOT NULL;

-- ── 2. Empezar la corrida de la semana ────────────────────────────────────

-- Devuelve la corrida real de los últimos 5 días (la que haya, terminada o
-- no) o la crea. El candado hace que dos llamadas a la vez no creen dos.
CREATE OR REPLACE FUNCTION public.semanal_empezar(p_titulo text)
RETURNS TABLE (envio_id bigint, nueva boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('glynbox_semanal_empezar'));

  SELECT e.id INTO v_id
    FROM push_envios e
   WHERE e.tipo = 'semanal' AND e.prueba = false
     AND e.creado_en >= now() - interval '5 days'
   ORDER BY e.creado_en, e.id
   LIMIT 1;
  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, false;
    RETURN;
  END IF;

  INSERT INTO push_envios (tipo, prueba, titulo, cuerpo, url, destinatarios)
  VALUES ('semanal', false, p_titulo, 'Empezando…', '/', 0)
  RETURNING id INTO v_id;
  INSERT INTO push_semanal_corridas (envio_id) VALUES (v_id);
  RETURN QUERY SELECT v_id, true;
END;
$$;

-- ── 3. El turno ───────────────────────────────────────────────────────────

-- Lo toma si nadie lo tiene o si venció (la invocación anterior se cortó).
-- Una sola UPDATE: si dos la piden a la vez, sólo una recibe la fila.
CREATE OR REPLACE FUNCTION public.semanal_tomar(p_envio bigint, p_segundos integer)
RETURNS SETOF public.push_semanal_corridas
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  UPDATE push_semanal_corridas c
     SET ocupada_hasta = now() + make_interval(secs => p_segundos)
   WHERE c.envio_id = p_envio
     AND c.terminada_en IS NULL
     AND (c.ocupada_hasta IS NULL OR c.ocupada_hasta < now())
  RETURNING c.*
$$;

-- ── 4. Reservar ───────────────────────────────────────────────────────────

-- p_filas: [{"user_id": "…", "media_type": "movie", "tmdb_id": 603,
--            "motivo": "estreno", "plataforma": "Netflix", "cuerpo": "…",
--            "aparatos": 1}, …]
-- Devuelve a quiénes anotó. Se saltea a quien ya tiene fila en este envío
-- (una tanda que se repite tras un corte) y a quien ya recibió ese título.
CREATE OR REPLACE FUNCTION public.semanal_reservar(p_envio bigint, p_filas jsonb)
RETURNS TABLE (user_id uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO push_semanal_enviados (envio_id, user_id, media_type, tmdb_id, motivo, plataforma, cuerpo, aparatos)
  SELECT p_envio, f.user_id, f.media_type, f.tmdb_id, f.motivo, f.plataforma, f.cuerpo, f.aparatos
    FROM jsonb_to_recordset(p_filas) AS f(
      user_id uuid, media_type text, tmdb_id integer, motivo text, plataforma text, cuerpo text, aparatos integer
    )
  ON CONFLICT DO NOTHING
  RETURNING push_semanal_enviados.user_id
$$;

REVOKE ALL ON FUNCTION public.semanal_empezar(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.semanal_tomar(bigint, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.semanal_reservar(bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.semanal_empezar(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.semanal_tomar(bigint, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.semanal_reservar(bigint, jsonb) TO service_role;

-- ── 5. pg_cron: seguir la corrida cada 5 minutos ──────────────────────────

-- Los viernes de 21:00 a 23:55 UTC (18 a 20:55 de Argentina). La primera
-- llamada la crea (también la crea el cron de Vercel de las 21 UTC); las
-- siguientes siguen hasta terminar, y después no hacen nada. Usa el mismo
-- secreto que la del día 1 (`glynbox_cron_secret` = DIA1_CRON_SECRET).
SELECT cron.unschedule('glynbox-semanal')
 WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'glynbox-semanal');
SELECT cron.schedule(
  'glynbox-semanal',
  '*/5 21-23 * * 5',
  $cron$
  SELECT net.http_get(
    url := 'https://www.glynbox.com/api/cron/resumen-semanal',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'glynbox_cron_secret')
    ),
    timeout_milliseconds := 60000
  )
  $cron$
);

-- ----------------------------------------------------------------
-- VERIFICAR (solo lectura):
--   SELECT jobname, schedule, active FROM cron.job WHERE jobname = 'glynbox-semanal';
--   SELECT e.id, e.cuerpo, c.revisados, c.tandas, c.terminada_en, c.resumen
--     FROM push_semanal_corridas c JOIN push_envios e ON e.id = c.envio_id
--    ORDER BY c.creada_en DESC LIMIT 5;
-- ----------------------------------------------------------------
