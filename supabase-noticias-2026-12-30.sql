-- ════════════════════════════════════════════════════════════════════════════
-- GLYNBOX — Noticias, etapa 1: tablas y fotos. 30/12/2026.
-- Se puede correr más de una vez.
--
--   noticias           la noticia. `estado = 'publicada'` con `publicada_en` en
--                      el futuro es una programada: no hay un tercer estado.
--   noticia_etiquetas  las películas, series y personas de las que habla, con su
--                      id de TMDB. Actor y director son la misma `person`.
--   noticia_likes      me gusta de la noticia.
--   noticia_comments   comentarios, con la misma forma que `guide_comments`: los
--                      me gusta van a `comment_likes` ('noticia') y los reportes
--                      a `content_reports` ('noticia_comment').
--
-- Los borradores y las programadas los oculta la RLS: con la clave pública no se
-- ven ni la noticia ni sus etiquetas, y no se pueden comentar. Escribir noticias
-- sólo puede el panel (/api/admin/noticias, con la service role).
--
-- Los borradores de la IA, cuando existan, son filas con `estado = 'borrador'`
-- más una columna que diga de dónde salieron: se aprueban desde el mismo panel.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. noticias ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.noticias (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug           text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 90),
  titulo         text        NOT NULL CHECK (length(btrim(titulo)) BETWEEN 1 AND 160),
  cuerpo         text        NOT NULL DEFAULT '' CHECK (length(cuerpo) <= 10000),
  pregunta       text        NOT NULL DEFAULT '' CHECK (length(pregunta) <= 300),
  -- Sólo TMDB, material de prensa o propias. La de TMDB es una ruta de
  -- image.tmdb.org; las otras dos, una ruta del bucket `noticias`.
  foto_origen    text        CHECK (foto_origen IN ('tmdb', 'prensa', 'propia')),
  foto_ruta      text,
  foto_ancho     integer     CHECK (foto_ancho > 0),
  foto_alto      integer     CHECK (foto_alto > 0),
  foto_credito   text        CHECK (length(foto_credito) <= 160),
  fuente_nombre  text        CHECK (length(fuente_nombre) <= 120),
  fuente_url     text        CHECK (fuente_url ~ '^https?://' AND length(fuente_url) <= 1000),
  estado         text        NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador', 'publicada')),
  publicada_en   timestamptz,
  creada_en      timestamptz NOT NULL DEFAULT now(),
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT noticias_foto_entera CHECK (
    (foto_ruta IS NULL AND foto_origen IS NULL AND foto_ancho IS NULL AND foto_alto IS NULL)
    OR (foto_ruta IS NOT NULL AND foto_origen IS NOT NULL AND foto_ancho IS NOT NULL AND foto_alto IS NOT NULL)
  ),
  -- Lo mínimo para publicar o programar. El largo del texto sólo avisa (panel).
  CONSTRAINT noticias_publicable CHECK (
    estado = 'borrador'
    OR (publicada_en IS NOT NULL AND btrim(cuerpo) <> '' AND btrim(pregunta) <> '' AND foto_ruta IS NOT NULL
        AND (foto_origen <> 'prensa' OR btrim(coalesce(foto_credito, '')) <> ''))
  )
);

CREATE INDEX IF NOT EXISTS noticias_publicadas_idx ON public.noticias (publicada_en DESC) WHERE estado = 'publicada';

ALTER TABLE public.noticias ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.noticias FROM anon, authenticated;
GRANT SELECT ON public.noticias TO anon, authenticated;

DROP POLICY IF EXISTS "Noticias publicadas visibles" ON public.noticias;
CREATE POLICY "Noticias publicadas visibles"
  ON public.noticias FOR SELECT
  USING (estado = 'publicada' AND publicada_en <= now());


-- ── 2. noticia_etiquetas ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.noticia_etiquetas (
  noticia_id uuid     NOT NULL REFERENCES public.noticias(id) ON DELETE CASCADE,
  tipo       text     NOT NULL CHECK (tipo IN ('movie', 'tv', 'person')),
  tmdb_id    integer  NOT NULL CHECK (tmdb_id > 0),
  nombre     text     NOT NULL CHECK (length(nombre) BETWEEN 1 AND 300),
  imagen     text,                 -- póster o foto de TMDB
  anio       smallint,
  orden      smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (noticia_id, tipo, tmdb_id)
);

CREATE INDEX IF NOT EXISTS noticia_etiquetas_ficha_idx ON public.noticia_etiquetas (tipo, tmdb_id);

ALTER TABLE public.noticia_etiquetas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.noticia_etiquetas FROM anon, authenticated;
GRANT SELECT ON public.noticia_etiquetas TO anon, authenticated;

-- La subconsulta pasa por la RLS de `noticias`: sólo existe si está publicada.
DROP POLICY IF EXISTS "Etiquetas de noticias publicadas" ON public.noticia_etiquetas;
CREATE POLICY "Etiquetas de noticias publicadas"
  ON public.noticia_etiquetas FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.noticias n WHERE n.id = noticia_id));


-- ── 3. noticia_likes ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.noticia_likes (
  noticia_id uuid        NOT NULL REFERENCES public.noticias(id) ON DELETE CASCADE,
  user_id    uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (noticia_id, user_id)
);

CREATE INDEX IF NOT EXISTS noticia_likes_usuario_idx ON public.noticia_likes (user_id);

ALTER TABLE public.noticia_likes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.noticia_likes FROM anon, authenticated;
GRANT SELECT ON public.noticia_likes TO anon, authenticated;
GRANT INSERT, DELETE ON public.noticia_likes TO authenticated;

DROP POLICY IF EXISTS "Me gusta de noticias visibles" ON public.noticia_likes;
CREATE POLICY "Me gusta de noticias visibles"
  ON public.noticia_likes FOR SELECT USING (true);

DROP POLICY IF EXISTS "Dar me gusta a noticias con la cuenta propia" ON public.noticia_likes;
CREATE POLICY "Dar me gusta a noticias con la cuenta propia"
  ON public.noticia_likes FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.noticias n WHERE n.id = noticia_id));

DROP POLICY IF EXISTS "Sacar el me gusta propio de noticias" ON public.noticia_likes;
CREATE POLICY "Sacar el me gusta propio de noticias"
  ON public.noticia_likes FOR DELETE TO authenticated
  USING (auth.uid() = user_id);


-- ── 4. noticia_comments ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.noticia_comments (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  noticia_id uuid        NOT NULL REFERENCES public.noticias(id) ON DELETE CASCADE,
  user_id    uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_id  uuid        REFERENCES public.noticia_comments(id) ON DELETE CASCADE,
  content    text        NOT NULL CHECK (length(content) > 0 AND length(content) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS noticia_comments_noticia_idx ON public.noticia_comments (noticia_id, created_at DESC);
CREATE INDEX IF NOT EXISTS noticia_comments_parent_idx  ON public.noticia_comments (parent_id);
CREATE INDEX IF NOT EXISTS noticia_comments_usuario_idx ON public.noticia_comments (user_id);

ALTER TABLE public.noticia_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.noticia_comments FROM anon, authenticated;
GRANT SELECT ON public.noticia_comments TO anon, authenticated;
GRANT INSERT, DELETE ON public.noticia_comments TO authenticated;

DROP POLICY IF EXISTS "Comentarios de noticias visibles" ON public.noticia_comments;
CREATE POLICY "Comentarios de noticias visibles"
  ON public.noticia_comments FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.noticias n WHERE n.id = noticia_id));

DROP POLICY IF EXISTS "Comentar noticias con la cuenta propia" ON public.noticia_comments;
CREATE POLICY "Comentar noticias con la cuenta propia"
  ON public.noticia_comments FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.noticias n WHERE n.id = noticia_id));

DROP POLICY IF EXISTS "Borrar los comentarios propios de noticias" ON public.noticia_comments;
CREATE POLICY "Borrar los comentarios propios de noticias"
  ON public.noticia_comments FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- Las tres funciones ya existen: son las de reseñas, listas y guías.
DROP TRIGGER IF EXISTS noticia_comments_respuesta ON public.noticia_comments;
CREATE TRIGGER noticia_comments_respuesta
  BEFORE INSERT ON public.noticia_comments
  FOR EACH ROW EXECUTE FUNCTION public.glynbox_respuesta_valida('noticia_id');

DROP TRIGGER IF EXISTS noticia_comments_borrar_me_gusta ON public.noticia_comments;
CREATE TRIGGER noticia_comments_borrar_me_gusta
  AFTER DELETE ON public.noticia_comments
  FOR EACH ROW EXECUTE FUNCTION public.glynbox_borrar_me_gusta_de_comentario('noticia');

DROP TRIGGER IF EXISTS noticia_comments_sin_links ON public.noticia_comments;
CREATE TRIGGER noticia_comments_sin_links
  BEFORE INSERT OR UPDATE OF content ON public.noticia_comments
  FOR EACH ROW EXECUTE FUNCTION public.glynbox_rechazar_links('content', 'No se permiten links en los comentarios');

-- Los CHECK, con lo que tenían en producción el 30/12/2026 más lo nuevo.
ALTER TABLE public.comment_likes DROP CONSTRAINT IF EXISTS comment_likes_comment_type_check;
ALTER TABLE public.comment_likes ADD CONSTRAINT comment_likes_comment_type_check
  CHECK (comment_type IN ('review', 'list', 'guide', 'noticia'));

ALTER TABLE public.content_reports DROP CONSTRAINT IF EXISTS content_reports_content_type_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_content_type_check
  CHECK (content_type IN ('guide_comment', 'list_comment', 'review', 'comment', 'noticia_comment'));


-- ── 5. Guardar desde el panel ───────────────────────────────────────────────
-- La noticia y sus etiquetas en una sola transacción. Sin `p_id`, la crea.

CREATE OR REPLACE FUNCTION public.noticia_guardar(p_id uuid, p_datos jsonb, p_etiquetas jsonb)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  d    noticias;
BEGIN
  d := jsonb_populate_record(NULL::noticias, p_datos);

  IF p_id IS NULL THEN
    INSERT INTO noticias (slug, titulo, cuerpo, pregunta, foto_origen, foto_ruta, foto_ancho, foto_alto,
                          foto_credito, fuente_nombre, fuente_url, estado, publicada_en)
    VALUES (d.slug, d.titulo, d.cuerpo, d.pregunta, d.foto_origen, d.foto_ruta, d.foto_ancho, d.foto_alto,
            d.foto_credito, d.fuente_nombre, d.fuente_url, d.estado, d.publicada_en)
    RETURNING id INTO v_id;
  ELSE
    UPDATE noticias SET
      slug = d.slug, titulo = d.titulo, cuerpo = d.cuerpo, pregunta = d.pregunta,
      foto_origen = d.foto_origen, foto_ruta = d.foto_ruta, foto_ancho = d.foto_ancho, foto_alto = d.foto_alto,
      foto_credito = d.foto_credito, fuente_nombre = d.fuente_nombre, fuente_url = d.fuente_url,
      estado = d.estado, publicada_en = d.publicada_en, actualizada_en = now()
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

REVOKE ALL ON FUNCTION public.noticia_guardar(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.noticia_guardar(uuid, jsonb, jsonb) TO service_role;


-- ── 6. Fotos ────────────────────────────────────────────────────────────────
-- Público para leer por URL. Sin políticas: sólo sube la service role.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('noticias', 'noticias', true, 5242880, ARRAY['image/webp'])
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit,
                               allowed_mime_types = EXCLUDED.allowed_mime_types;

NOTIFY pgrst, 'reload schema';

COMMIT;
