-- ════════════════════════════════════════════════════════════════════════════
-- Las reseñas de @Ferlageok en inglés — 29/11/2026
--
-- Las fichas en inglés (/en/movie, /en/tv) muestran `body_en` en vez de `body`
-- en las reseñas de @Ferlageok (components/ReviewsSection.tsx). Las de los
-- demás no se traducen: la columna existe para todas, pero sólo se muestra en
-- las de él.
--
-- Si cambia el texto en castellano y el mismo UPDATE no trae la traducción,
-- `body_en` queda en NULL: la ficha en inglés muestra el castellano en vez de
-- una traducción de otro texto, hasta que se vuelva a traducir.
--
-- La traducción es con DeepL Free (DEEPL_API_KEY en Vercel): ver
-- lib/deepl.ts y app/api/cron/traducir-resenas/route.ts.
--
-- Seguro de correr más de una vez. No cambia el texto de nadie.
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS body_en text;

COMMENT ON COLUMN public.reviews.body_en IS
  'Traducción al inglés de body. Sólo se muestra en las reseñas de @Ferlageok, en las fichas en inglés.';

CREATE OR REPLACE FUNCTION public.reviews_body_en_vieja()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.body IS DISTINCT FROM OLD.body AND NEW.body_en IS NOT DISTINCT FROM OLD.body_en THEN
    NEW.body_en := NULL;
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS reviews_body_en_vieja ON public.reviews;
CREATE TRIGGER reviews_body_en_vieja
  BEFORE UPDATE OF body ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.reviews_body_en_vieja();


-- ── Guardar la traducción no cuenta como edición ───────────────────────────
-- `updated_at` es la versión de la imagen para compartir y el `lastmod` del
-- sitemap: un UPDATE que sólo cambia `body_en` no lo mueve. Es el mismo
-- trigger de antes (la función compartida handle_updated_at no se toca), con
-- la condición agregada.

DROP TRIGGER IF EXISTS reviews_updated_at ON public.reviews;
CREATE TRIGGER reviews_updated_at
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW
  WHEN ((to_jsonb(OLD) - 'body_en' - 'updated_at') IS DISTINCT FROM (to_jsonb(NEW) - 'body_en' - 'updated_at'))
  EXECUTE FUNCTION public.handle_updated_at();


-- ── Traducir al publicar o editar ──────────────────────────────────────────
-- Cuando @Ferlageok publica una reseña o cambia el texto (desde la web o la
-- app), la base le avisa a /api/cron/traducir-resenas, que traduce con DeepL
-- y guarda `body_en`. pg_net manda el aviso después del COMMIT y no espera la
-- respuesta: publicar no se demora. Con el secreto del vault que usan las
-- otras tareas (`glynbox_cron_secret` = DIA1_CRON_SECRET en Vercel).

CREATE OR REPLACE FUNCTION public.reviews_traducir()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.body IS NULL OR btrim(NEW.body) = '' THEN RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' AND NEW.body IS NOT DISTINCT FROM OLD.body AND NEW.body_en IS NOT NULL THEN
    RETURN NULL;
  END IF;
  PERFORM net.http_post(
    url := 'https://www.glynbox.com/api/cron/traducir-resenas',
    body := jsonb_build_object('id', NEW.id),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'glynbox_cron_secret')
    ),
    timeout_milliseconds := 60000
  );
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Nunca frena la publicación: el barrido de cada hora la traduce igual.
  RAISE WARNING 'reviews_traducir %: %', NEW.id, SQLERRM;
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION public.reviews_traducir() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS reviews_traducir ON public.reviews;
CREATE TRIGGER reviews_traducir
  AFTER INSERT OR UPDATE OF body ON public.reviews
  FOR EACH ROW
  WHEN (NEW.user_id = '6c76de2c-8600-4fb0-bc62-75a1746f40b9'::uuid)
  EXECUTE FUNCTION public.reviews_traducir();


-- ── Barrido de respaldo, cada hora a las :40 ───────────────────────────────
-- Traduce las que hayan quedado sin `body_en` (un aviso perdido, DeepL caído).
-- Sin pendientes es una consulta y nada más.

SELECT cron.unschedule('glynbox-traducir-resenas')
 WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'glynbox-traducir-resenas');
SELECT cron.schedule('glynbox-traducir-resenas', '40 * * * *', $cron$
  SELECT net.http_get(
    url := 'https://www.glynbox.com/api/cron/traducir-resenas',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'glynbox_cron_secret')
    ),
    timeout_milliseconds := 60000
  );
$cron$);
