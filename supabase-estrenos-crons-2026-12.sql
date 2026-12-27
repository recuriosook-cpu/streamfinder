-- ================================================================
-- GLYNBOX — Los dos trabajos por hora de los estrenos y del aviso de
-- disponibilidad. Correr DESPUÉS del deploy de las rutas.
-- ================================================================
--
-- Cada uno hace una tanda chica por hora y, cuando terminó lo del día, las
-- llamadas siguientes no hacen nada. Los minutos (22 y 48) son los que dejan
-- libres los demás trabajos (ver supabase-crons-escalonados-2026-10.sql).

-- La foto del catálogo: ~700 pedidos a TMDB por hora.
SELECT cron.unschedule('glynbox-catalogo') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'glynbox-catalogo');
SELECT cron.schedule(
  'glynbox-catalogo',
  '22 * * * *',
  $cron$
  SELECT net.http_get(
    url := 'https://www.glynbox.com/api/cron/catalogo',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'glynbox_cron_secret')
    ),
    timeout_milliseconds := 240000
  )
  $cron$
);

-- "Llegó a tus plataformas": ~700 títulos por hora.
SELECT cron.unschedule('glynbox-disponibilidad') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'glynbox-disponibilidad');
SELECT cron.schedule(
  'glynbox-disponibilidad',
  '48 * * * *',
  $cron$
  SELECT net.http_get(
    url := 'https://www.glynbox.com/api/cron/disponibilidad',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'glynbox_cron_secret')
    ),
    timeout_milliseconds := 240000
  )
  $cron$
);
