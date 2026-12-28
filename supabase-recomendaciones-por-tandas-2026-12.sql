-- ================================================================
-- GLYNBOX — "Ferlage te recomienda ver" por tandas
-- Correr en: Supabase Dashboard > SQL Editor > New query
-- ANTES de publicar la web. Seguro de correr más de una vez.
-- ================================================================
--
-- Hasta el 2026-12 el panel mandaba a todos en un solo pedido de 60 segundos.
-- Con más de 8.000 aparatos ya no alcanzaba: los del 19, 21 y 27/12 se
-- cortaron y no quedó a cuántos les llegó.
--
-- Ahora (lib/recomendaciones-envio.ts) la lista de destinatarios se guarda
-- entera antes de mandar y sale de a 100. Cada lote se reserva antes de
-- mandarse: si algo se corta, se sigue con los que quedaron pendientes y a
-- nadie le llegan dos. El lote del corte puede quedar sin la push.
--
--   push_recomendacion_corridas  una fila por envío real: los textos y el turno.
--   push_recomendacion_destinos  una fila por aparato: si salió y cómo le fue.
--                                También es lo que mira el tope semanal. Se
--                                borra a los 8 días.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.push_recomendacion_corridas (
  envio_id      bigint      PRIMARY KEY REFERENCES public.push_envios(id) ON DELETE CASCADE,
  titulo_en     text        NOT NULL,
  cuerpo_en     text        NOT NULL,
  ocupada_hasta timestamptz,
  terminada_en  timestamptz,
  creada_en     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.push_recomendacion_destinos (
  envio_id     bigint NOT NULL REFERENCES public.push_recomendacion_corridas(envio_id) ON DELETE CASCADE,
  push_token   text   NOT NULL,
  user_id      uuid   NOT NULL,
  reservado_en timestamptz,          -- NULL = todavía no se mandó
  resultado    text CHECK (resultado IN ('ok', 'fallo')),  -- NULL con reserva = se cortó antes de saberlo
  ticket       text,
  PRIMARY KEY (envio_id, push_token)
);
CREATE INDEX IF NOT EXISTS push_recomendacion_destinos_usuario_idx
  ON public.push_recomendacion_destinos (user_id, reservado_en);

-- Sólo la service role.
ALTER TABLE public.push_recomendacion_corridas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_recomendacion_destinos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_recomendacion_corridas, public.push_recomendacion_destinos FROM anon, authenticated;
GRANT ALL ON public.push_recomendacion_corridas, public.push_recomendacion_destinos TO service_role;

-- Guarda la corrida y sus destinatarios: todos los aparatos, menos los de quien
-- apagó "Recomendaciones de Ferlage". Devuelve cuántos son.
CREATE OR REPLACE FUNCTION public.recomendacion_preparar(p_envio bigint, p_titulo_en text, p_cuerpo_en text)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_total integer;
BEGIN
  DELETE FROM push_recomendacion_destinos d
   USING push_recomendacion_corridas c
   WHERE c.envio_id = d.envio_id AND c.terminada_en < now() - interval '8 days';

  INSERT INTO push_recomendacion_corridas (envio_id, titulo_en, cuerpo_en)
  VALUES (p_envio, p_titulo_en, p_cuerpo_en);

  INSERT INTO push_recomendacion_destinos (envio_id, push_token, user_id)
  SELECT p_envio, u.push_token, u.user_id
    FROM user_devices u
    LEFT JOIN profiles p ON p.id = u.user_id
   WHERE coalesce(u.push_token, '') <> ''
     AND (p.notification_preferences->>'recomendaciones_ferlage') IS DISTINCT FROM 'false'
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_total = ROW_COUNT;

  UPDATE push_envios SET destinatarios = v_total WHERE id = p_envio;
  RETURN v_total;
END;
$$;

-- El turno: lo toma si nadie lo tiene o si venció (la invocación se cortó).
CREATE OR REPLACE FUNCTION public.recomendacion_tomar(p_envio bigint, p_segundos integer)
RETURNS SETOF public.push_recomendacion_corridas
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  UPDATE push_recomendacion_corridas c
     SET ocupada_hasta = now() + make_interval(secs => p_segundos)
   WHERE c.envio_id = p_envio
     AND c.terminada_en IS NULL
     AND (c.ocupada_hasta IS NULL OR c.ocupada_hasta < now())
  RETURNING c.*
$$;

-- El próximo lote, ya marcado como reservado, con el idioma de cada persona.
CREATE OR REPLACE FUNCTION public.recomendacion_reservar(p_envio bigint, p_cuantos integer)
RETURNS TABLE (push_token text, idioma text)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  WITH lote AS (
    SELECT d.push_token FROM push_recomendacion_destinos d
     WHERE d.envio_id = p_envio AND d.reservado_en IS NULL
     ORDER BY d.push_token
     LIMIT p_cuantos
     FOR UPDATE SKIP LOCKED
  ), reservados AS (
    UPDATE push_recomendacion_destinos d SET reservado_en = now()
      FROM lote
     WHERE d.envio_id = p_envio AND d.push_token = lote.push_token
    RETURNING d.push_token, d.user_id
  )
  SELECT r.push_token, p.idioma FROM reservados r LEFT JOIN profiles p ON p.id = r.user_id
$$;

-- Lo que contestó Expo por un lote, y los totales del panel al día.
-- p_filas: [{"push_token": "…", "resultado": "ok", "ticket": "…"}, …]
CREATE OR REPLACE FUNCTION public.recomendacion_guardar(p_envio bigint, p_filas jsonb, p_borrados integer)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  WITH f AS (
    SELECT * FROM jsonb_to_recordset(p_filas) AS x(push_token text, resultado text, ticket text)
  ), guardados AS (
    UPDATE push_recomendacion_destinos d SET resultado = f.resultado, ticket = f.ticket
      FROM f
     WHERE d.envio_id = p_envio AND d.push_token = f.push_token AND d.resultado IS NULL
    RETURNING d.resultado
  )
  UPDATE push_envios e
     SET enviados = coalesce(e.enviados, 0) + (SELECT count(*) FROM guardados WHERE resultado = 'ok'),
         fallidos = coalesce(e.fallidos, 0) + (SELECT count(*) FROM guardados WHERE resultado = 'fallo'),
         tokens_borrados = e.tokens_borrados + p_borrados
   WHERE e.id = p_envio
$$;

-- Cierra una sola vez: pasa los tickets a push_envios para revisar los recibos.
-- Lo reservado sin respuesta (el lote de un corte) cuenta como fallido.
CREATE OR REPLACE FUNCTION public.recomendacion_cerrar(p_envio bigint)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE push_recomendacion_corridas SET terminada_en = now(), ocupada_hasta = NULL
   WHERE envio_id = p_envio AND terminada_en IS NULL;
  IF NOT FOUND THEN RETURN; END IF;

  UPDATE push_envios e
     SET enviados = t.ok,
         fallidos = t.fallo,
         tickets = t.tickets,
         recibos_revisados_en = CASE WHEN t.tickets IS NULL THEN now() END
    FROM (
      SELECT count(*) FILTER (WHERE resultado = 'ok') AS ok,
             count(*) FILTER (WHERE reservado_en IS NOT NULL AND resultado IS DISTINCT FROM 'ok') AS fallo,
             jsonb_agg(jsonb_build_object('id', ticket, 'token', push_token)) FILTER (WHERE ticket IS NOT NULL) AS tickets
        FROM push_recomendacion_destinos WHERE envio_id = p_envio
    ) t
   WHERE e.id = p_envio;
END;
$$;

REVOKE ALL ON FUNCTION public.recomendacion_preparar(bigint, text, text),
  public.recomendacion_tomar(bigint, integer), public.recomendacion_reservar(bigint, integer),
  public.recomendacion_guardar(bigint, jsonb, integer), public.recomendacion_cerrar(bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recomendacion_preparar(bigint, text, text),
  public.recomendacion_tomar(bigint, integer), public.recomendacion_reservar(bigint, integer),
  public.recomendacion_guardar(bigint, jsonb, integer), public.recomendacion_cerrar(bigint)
  TO service_role;

-- ── pg_cron: retomar lo que se cortó ──────────────────────────────────────
-- Cada 5 minutos mira si quedó un envío abierto y libre. Si no hay, no llama a
-- la web: sin envíos cortados no gasta nada en Vercel.
SELECT cron.schedule(
  'glynbox-recomendaciones',
  '*/5 * * * *',
  $cron$
  SELECT net.http_get(
    url := 'https://www.glynbox.com/api/cron/recomendaciones',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'glynbox_cron_secret')
    ),
    timeout_milliseconds := 60000
  )
  WHERE EXISTS (
    SELECT 1 FROM public.push_recomendacion_corridas
     WHERE terminada_en IS NULL AND creada_en < now() - interval '1 minute'
       AND (ocupada_hasta IS NULL OR ocupada_hasta < now())
  )
  $cron$
);

-- ----------------------------------------------------------------
-- VERIFICAR (solo lectura):
--   SELECT e.id, e.cuerpo, e.destinatarios, e.enviados, e.fallidos, c.terminada_en
--     FROM push_recomendacion_corridas c JOIN push_envios e ON e.id = c.envio_id
--    ORDER BY c.creada_en DESC LIMIT 5;
-- ----------------------------------------------------------------
