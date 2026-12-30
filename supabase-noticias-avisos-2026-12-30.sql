-- ════════════════════════════════════════════════════════════════════════════
-- GLYNBOX — Noticias, etapa 4: el aviso al celular. 30/12/2026.
-- Se puede correr más de una vez. Correr ANTES de publicar la web.
--
-- Una noticia marcada (`avisar`) manda una push cuando sale: una por día como
-- máximo (día de Argentina), una sola vez por noticia, y sólo a quien usa la
-- app en castellano y no apagó "Noticias". Los topes los pone la base, con
-- índices únicos: no dependen de que el panel cuente bien.
--
-- Usa las tandas de "Ferlage te recomienda ver" (push_recomendacion_*), con
-- `push_envios.tipo = 'noticia'`: el tope semanal sólo cuenta 'recomendacion'.
--
-- Esto no enciende nada: la web llama a `noticia_avisar` sólo con
-- NEXT_PUBLIC_AVISOS_NOTICIAS = 'true' (lib/noticias.ts).
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. La marca y qué pasó con el aviso ─────────────────────────────────────

ALTER TABLE public.noticias ADD COLUMN IF NOT EXISTS avisar boolean NOT NULL DEFAULT false;
ALTER TABLE public.noticias ADD COLUMN IF NOT EXISTS aviso  text;
ALTER TABLE public.noticias DROP CONSTRAINT IF EXISTS noticias_aviso_check;
ALTER TABLE public.noticias ADD CONSTRAINT noticias_aviso_check
  CHECK (aviso IN ('enviado', 'apagado', 'dia_ocupado', 'vieja'));

CREATE UNIQUE INDEX IF NOT EXISTS noticias_un_aviso_por_dia
  ON public.noticias (((publicada_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date))
  WHERE avisar AND estado = 'publicada';

-- ── 2. El envío ─────────────────────────────────────────────────────────────

ALTER TABLE public.push_envios DROP CONSTRAINT IF EXISTS push_envios_tipo_check;
ALTER TABLE public.push_envios ADD CONSTRAINT push_envios_tipo_check
  CHECK (tipo = ANY (ARRAY['recomendacion', 'semanal', 'dia1', 'wrapped', 'noticia']));
ALTER TABLE public.push_envios ADD COLUMN IF NOT EXISTS noticia_id uuid REFERENCES public.noticias(id) ON DELETE SET NULL;

-- Aunque se borre la noticia, el día queda usado.
CREATE UNIQUE INDEX IF NOT EXISTS push_envios_una_noticia_por_dia
  ON public.push_envios (((creado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date))
  WHERE tipo = 'noticia' AND NOT prueba;
CREATE UNIQUE INDEX IF NOT EXISTS push_envios_una_vez_por_noticia
  ON public.push_envios (noticia_id)
  WHERE tipo = 'noticia' AND NOT prueba;

-- Deja listo el aviso de una noticia que acaba de salir: el envío, su corrida y
-- la lista de aparatos. Lo manda `seguirRecomendacion` (lib/recomendaciones-envio.ts).
-- Llamarla dos veces devuelve el mismo envío.
CREATE OR REPLACE FUNCTION public.noticia_avisar(p_noticia uuid, p_titulo text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n       noticias;
  v_envio bigint;
  v_total integer;
BEGIN
  SELECT * INTO n FROM noticias WHERE id = p_noticia FOR UPDATE;
  IF NOT FOUND OR NOT n.avisar OR n.estado <> 'publicada' OR n.publicada_en > now() THEN
    RETURN jsonb_build_object('resultado', NULL);
  END IF;

  SELECT id INTO v_envio FROM push_envios WHERE noticia_id = n.id AND tipo = 'noticia' AND NOT prueba;
  IF FOUND THEN
    RETURN jsonb_build_object('resultado', 'enviado', 'envio', v_envio);
  END IF;

  IF n.publicada_en < now() - interval '3 hours' THEN
    UPDATE noticias SET aviso = 'vieja' WHERE id = n.id;
    RETURN jsonb_build_object('resultado', 'vieja');
  END IF;

  BEGIN
    INSERT INTO push_envios (tipo, prueba, titulo, cuerpo, url, destinatarios, noticia_id)
    VALUES ('noticia', false, p_titulo, n.titulo, '/noticias/' || n.slug, 0, n.id)
    RETURNING id INTO v_envio;
  EXCEPTION WHEN unique_violation THEN
    UPDATE noticias SET aviso = 'dia_ocupado' WHERE id = n.id;
    RETURN jsonb_build_object('resultado', 'dia_ocupado');
  END;

  -- Sólo hay castellano: si alguien cambia de idioma en el medio, le llega el mismo texto.
  INSERT INTO push_recomendacion_corridas (envio_id, titulo_en, cuerpo_en) VALUES (v_envio, p_titulo, n.titulo);

  -- Sin idioma guardado cuenta como castellano, igual que `normalizarIdioma` en la web.
  INSERT INTO push_recomendacion_destinos (envio_id, push_token, user_id)
  SELECT v_envio, u.push_token, u.user_id
    FROM user_devices u
    LEFT JOIN profiles p ON p.id = u.user_id
   WHERE coalesce(u.push_token, '') <> ''
     AND coalesce(p.idioma, 'es') !~* '^\s*(en|pt)'
     AND (p.notification_preferences->>'noticias') IS DISTINCT FROM 'false'
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_total = ROW_COUNT;

  UPDATE push_envios SET destinatarios = v_total WHERE id = v_envio;
  UPDATE noticias SET aviso = 'enviado' WHERE id = n.id;
  RETURN jsonb_build_object('resultado', 'enviado', 'envio', v_envio);
END;
$$;
REVOKE ALL ON FUNCTION public.noticia_avisar(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.noticia_avisar(uuid, text) TO service_role;

-- ── 3. Guardar la marca desde el panel ──────────────────────────────────────

CREATE OR REPLACE FUNCTION public.noticia_guardar(p_id uuid, p_datos jsonb, p_etiquetas jsonb)
RETURNS uuid
LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE
  v_id uuid;
  d    noticias;
BEGIN
  d := jsonb_populate_record(NULL::noticias, p_datos);

  IF p_id IS NULL THEN
    INSERT INTO noticias (slug, titulo, cuerpo, pregunta, foto_origen, foto_ruta, foto_ancho, foto_alto,
                          foto_credito, fuente_nombre, fuente_url, estado, publicada_en, avisar)
    VALUES (d.slug, d.titulo, d.cuerpo, d.pregunta, d.foto_origen, d.foto_ruta, d.foto_ancho, d.foto_alto,
            d.foto_credito, d.fuente_nombre, d.fuente_url, d.estado, d.publicada_en, coalesce(d.avisar, false))
    RETURNING id INTO v_id;
  ELSE
    UPDATE noticias SET
      slug = d.slug, titulo = d.titulo, cuerpo = d.cuerpo, pregunta = d.pregunta,
      foto_origen = d.foto_origen, foto_ruta = d.foto_ruta, foto_ancho = d.foto_ancho, foto_alto = d.foto_alto,
      foto_credito = d.foto_credito, fuente_nombre = d.fuente_nombre, fuente_url = d.fuente_url,
      estado = d.estado, publicada_en = d.publicada_en, avisar = coalesce(d.avisar, false), actualizada_en = now()
    WHERE id = p_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'no_data_found', MESSAGE = 'Esa noticia ya no existe';
    END IF;
  END IF;

  DELETE FROM noticia_etiquetas WHERE noticia_id = v_id;
  INSERT INTO noticia_etiquetas (noticia_id, tipo, tmdb_id, nombre, imagen, anio, orden)
  SELECT v_id, e.v->>'tipo', (e.v->>'tmdb_id')::integer, e.v->>'nombre', e.v->>'imagen', (e.v->>'anio')::smallint, e.n
    FROM jsonb_array_elements(coalesce(p_etiquetas, '[]'::jsonb)) WITH ORDINALITY AS e(v, n);

  RETURN v_id;
END
$$;

-- ── 4. Que la app vieja no vuelva a prender lo que se apagó ─────────────────
-- Hasta la 1.0.29 la app guarda las preferencias enteras y sin las claves que
-- no conoce: cambiar cualquier otra borraba `noticias`, y sin clave es prendida.

CREATE OR REPLACE FUNCTION public.profiles_conservar_aviso_noticias() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.notification_preferences := NEW.notification_preferences
    || jsonb_build_object('noticias', OLD.notification_preferences->'noticias');
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS profiles_conservar_aviso_noticias ON public.profiles;
CREATE TRIGGER profiles_conservar_aviso_noticias BEFORE UPDATE OF notification_preferences ON public.profiles
  FOR EACH ROW WHEN (
    OLD.notification_preferences ? 'noticias'
    AND jsonb_typeof(NEW.notification_preferences) = 'object'
    AND NOT (NEW.notification_preferences ? 'noticias')
  )
  EXECUTE FUNCTION public.profiles_conservar_aviso_noticias();

NOTIFY pgrst, 'reload schema';
