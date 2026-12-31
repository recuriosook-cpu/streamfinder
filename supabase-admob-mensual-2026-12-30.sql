-- ================================================================
-- GLYNBOX — Ganancias de AdMob por mes y por app, con mediación
-- Correr en: Supabase Dashboard (proyecto de GLYNBOX) > SQL Editor > New query
-- Seguro de correr más de una vez.
-- ================================================================
--
-- Una fila por mes calendario y app, con lo que pagan la red de AdMob y las de
-- mediación (Liftoff, InMobi). La llena `/api/cron/admob-stats` una vez por día; la lee
-- `/api/admin/ganancias` para los gráficos por mes de `/admin` (Glynbox) y
-- `/admin/potion`.
--
-- Aparte de `admob_stats` porque aquélla es sólo de Potion Bottle, por día,
-- formato y país, y arranca en septiembre de 2026.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.admob_mensual (
  -- El primer día del mes. Los meses son los de AdMob (hora de Los Ángeles).
  mes              DATE NOT NULL CHECK (extract(day FROM mes) = 1),
  -- El ID de la app en AdMob: Android y iPhone van en filas separadas. Cuál es
  -- cuál está en `lib/admob-meses.ts`.
  app              TEXT NOT NULL,
  -- Ganancia estimada, en millonésimas de dólar, como la da la API.
  ganancia_micros  BIGINT NOT NULL DEFAULT 0,
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (mes, app)
);

-- Cerrada para todos menos la service role, como `admob_stats`.
ALTER TABLE public.admob_mensual ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admob_mensual FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.admob_mensual TO service_role;
