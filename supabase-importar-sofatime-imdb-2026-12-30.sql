-- Importar desde Sofa Time e IMDb (30/12/2026): tampoco suma puntos.
--
-- app/importar/page.tsx guarda lo importado con `origen` = 'letterboxd',
-- 'sofatime' o 'imdb'. Los triggers de puntos sólo conocían 'letterboxd'
-- (supabase-puntos-deslizar-2026-10.sql, supabase-puntos-etapa2-2026-09.sql).
--
-- Correrlo ANTES de publicar la web: si no, lo importado en el medio suma.
--
-- El Wrapped no cambia: lo de Letterboxd sigue afuera porque entra con la
-- fecha de importación; Sofa Time e IMDb traen la fecha de verdad, así que
-- cuentan en su año (salvo las cargas de 10 o más con la misma fecha exacta,
-- que wrapped_vistas ya descarta).

BEGIN;

CREATE OR REPLACE FUNCTION public.es_importado(p_origen text)
RETURNS boolean LANGUAGE sql IMMUTABLE
SET search_path TO 'public'
AS $$ SELECT COALESCE(p_origen IN ('letterboxd', 'sofatime', 'imdb'), false) $$;

CREATE OR REPLACE FUNCTION public.puntos_por_vista()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.origen = 'deslizar' THEN
    RETURN NEW;
  END IF;

  PERFORM otorgar_puntos(
    NEW.user_id, 'vista', NEW.media_type || ':' || NEW.media_id,
    CASE WHEN es_importado(NEW.origen) THEN 0 WHEN NEW.media_type = 'tv' THEN 5 ELSE 3 END);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'puntos_por_vista: %', SQLERRM;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.puntos_por_watchlist()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM otorgar_puntos(
    NEW.user_id, 'watchlist', NEW.media_type || ':' || NEW.media_id,
    CASE WHEN es_importado(NEW.origen) THEN 0 ELSE 1 END);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'puntos_por_watchlist: %', SQLERRM;
  RETURN NEW;
END;
$function$;

COMMIT;
