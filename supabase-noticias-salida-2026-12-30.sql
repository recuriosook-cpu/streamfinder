-- ════════════════════════════════════════════════════════════════════════════
-- GLYNBOX — Noticias, etapa 2: la salida de las programadas. 30/12/2026.
-- Se puede correr más de una vez. Correr DESPUÉS de publicar la web.
--
-- Una programada se vuelve visible sola cuando llega su hora (la RLS mira
-- `publicada_en <= now()`), pero la web tiene copias cacheadas. Cada 5 minutos,
-- si salió alguna que no se procesó, se llama a /api/cron/noticias, que borra
-- esas copias y anota `salida_en`. Si no salió ninguna, no llama a Vercel.
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE public.noticias ADD COLUMN IF NOT EXISTS salida_en timestamptz;

-- Si se la vuelve a programar o a publicar, su salida es otra: hay que procesarla de nuevo.
CREATE OR REPLACE FUNCTION public.noticia_salida_de_nuevo() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.salida_en := NULL;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS noticia_salida_de_nuevo ON public.noticias;
CREATE TRIGGER noticia_salida_de_nuevo BEFORE UPDATE ON public.noticias
  FOR EACH ROW WHEN (OLD.publicada_en IS DISTINCT FROM NEW.publicada_en OR OLD.estado IS DISTINCT FROM NEW.estado)
  EXECUTE FUNCTION public.noticia_salida_de_nuevo();

SELECT cron.schedule(
  'glynbox-noticias',
  '*/5 * * * *',
  $cron$
  SELECT net.http_get(
    url := 'https://www.glynbox.com/api/cron/noticias',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'glynbox_cron_secret')
    ),
    timeout_milliseconds := 60000
  )
  WHERE EXISTS (
    SELECT 1 FROM public.noticias
     WHERE estado = 'publicada' AND publicada_en <= now() AND salida_en IS NULL
  )
  $cron$
);

-- Volver atrás: SELECT cron.unschedule('glynbox-noticias');
