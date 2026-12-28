-- ============================================================================
-- Reseñas sin etiquetas de HTML.
--
-- Letterboxd exporta las reseñas con <i>, <b>, <em>, <strong> y <blockquote>, y
-- la web y la app muestran el texto tal cual. Se limpian al guardar, acá y no en
-- el importador, para que valga también para la app y para quien las pega a mano.
--
-- Sólo esas cinco etiquetas exactas: "<3" o "a < b" quedan como están.
-- Las citas pasan a comillas, en su propio renglón.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.resena_sin_etiquetas(t text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  IF t IS NULL OR t !~* '</?(i|b|em|strong|blockquote)>' THEN RETURN t; END IF;
  t := regexp_replace(t, '</?(i|b|em|strong)>', '', 'gi');
  -- Citas vacías, y citas que ya traen sus comillas: sin agregar otras.
  t := regexp_replace(t, '<blockquote>\s*</blockquote>', '', 'gi');
  t := regexp_replace(t, '<blockquote>\s*["“«]([^"“”«»<]*)["”»]\s*</blockquote>', '<blockquote>\1</blockquote>', 'gi');
  -- La cita empieza y termina renglón.
  t := regexp_replace(t, '([^\s])[ \t]*<blockquote>', E'\\1\n<blockquote>', 'gi');
  t := regexp_replace(t, '</blockquote>[ \t]*([^\s])', E'</blockquote>\n\\1', 'gi');
  t := regexp_replace(t, '<blockquote>\s*([^<]*(?:<(?!/?blockquote>)[^<]*)*)</blockquote>', '“\1</blockquote>', 'gi');
  t := regexp_replace(t, '\s*</blockquote>', '”', 'gi');
  -- Una apertura sin cierre.
  t := regexp_replace(t, '<blockquote>', '', 'gi');
  RETURN btrim(t, E' \t\r\n');
END
$$;

CREATE OR REPLACE FUNCTION public.reviews_limpiar_etiquetas()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.body    := public.resena_sin_etiquetas(NEW.body);
  NEW.body_en := public.resena_sin_etiquetas(NEW.body_en);
  RETURN NEW;
END
$$;

-- El nombre importa: los triggers corren por orden alfabético y éste va antes
-- que `reviews_sin_links`, que así revisa el texto que de verdad se guarda.
DROP TRIGGER IF EXISTS reviews_0_limpiar_etiquetas ON public.reviews;
CREATE TRIGGER reviews_0_limpiar_etiquetas
  BEFORE INSERT OR UPDATE OF body, body_en ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.reviews_limpiar_etiquetas();

-- Las que ya estaban (176). Sin triggers: no son ediciones de la persona, así
-- que no suman puntos, no cambian `updated_at` y no se vuelven a traducir.
SET LOCAL session_replication_role = replica;
UPDATE public.reviews
SET body = public.resena_sin_etiquetas(body), body_en = public.resena_sin_etiquetas(body_en)
WHERE body ~* '</?(i|b|em|strong|blockquote)>' OR body_en ~* '</?(i|b|em|strong|blockquote)>';

COMMIT;
