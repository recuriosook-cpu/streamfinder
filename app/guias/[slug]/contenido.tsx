import type { ComponentProps } from 'react'
import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'
import { notFound } from 'next/navigation'
import Link from '@/components/Enlace'
import { ArrowLeft } from 'lucide-react'
import CompartirHistoria from '@/components/CompartirHistoria'
import ComentariosHilo from '@/components/comentarios/ComentariosHilo'
import CantidadComentarios from '@/components/comentarios/CantidadComentarios'
import { getGuideBySlug } from '@/lib/guides'
import { alternativasDe, conIdioma, localeDe, tr, localeOg, type Idioma } from '@/lib/idioma'
import { MovieGrid } from '@/components/guides/MovieGrid'
import { MovieCard } from '@/components/guides/MovieCard'
import { CalloutBox } from '@/components/guides/CalloutBox'
import { evaluate } from '@mdx-js/mdx'
import * as runtime from 'react/jsx-runtime'

export async function metadataGuia(slug: string, idioma: Idioma): Promise<Metadata> {
  const guide = getGuideBySlug(slug, idioma)
  if (!guide) return {}
  const ogImage = guide.heroImage
    ? `https://www.glynbox.com${guide.heroImage}`
    : undefined
  return {
    title:       `${guide.title} — Glynbox`,
    description: guide.description,
    openGraph: {
      title:       guide.title,
      description: guide.description,
      type:        'article',
      ...localeOg(idioma),
      publishedTime: guide.publishedAt,
      modifiedTime:  guide.updatedAt,
      authors:       [guide.author],
      tags:          guide.tags,
      ...(ogImage && { images: [{ url: ogImage, width: 1200, height: 600 }] }),
    },
    twitter: {
      card:        'summary_large_image',
      title:       guide.title,
      description: guide.description,
      ...(ogImage && { images: [ogImage] }),
    },
    alternates: {
      canonical: `https://www.glynbox.com${conIdioma(idioma, `/guias/${encodeURIComponent(slug)}`)}`,
      languages: alternativasDe(`/guias/${encodeURIComponent(slug)}`),
    },
    itunes: itunesPara(`/guias/${encodeURIComponent(slug)}`),
  }
}

// ── MDX components available inside guide content ─────────────────────────

const MDX_COMPONENTS = {
  MovieGrid,
  MovieCard,
  CalloutBox,
}

/** En portugués y en inglés, los recuadros con su etiqueta y los links internos con `/pt` o `/en`. */
const mdxEn = (idioma: Idioma) => ({
  ...MDX_COMPONENTS,
  CalloutBox: (props: ComponentProps<typeof CalloutBox>) => <CalloutBox {...props} idioma={idioma} />,
  a: ({ href, ...resto }: ComponentProps<'a'>) => <a href={href && conIdioma(idioma, href)} {...resto} />,
})

// ── Page ──────────────────────────────────────────────────────────────────

/** Una guía, en castellano (`/guias/[slug]`), en portugués (`/pt/guias/[slug]`) o en inglés (`/en/guias/[slug]`). */
export default async function ContenidoGuia({ slug, idioma }: { slug: string; idioma: Idioma }) {
  const guide = getGuideBySlug(slug, idioma)
  if (!guide) notFound()

  // Compile MDX at build time (SSG)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { default: MDXContent } = await evaluate(guide.content, {
    ...(runtime as any),
  }) as { default: React.ComponentType<{ components?: Record<string, unknown> }> }

  const date = new Date(guide.publishedAt).toLocaleDateString(localeDe(idioma), {
    day: 'numeric', month: 'long', year: 'numeric',
  })

  // JSON-LD Article schema
  const jsonLd = {
    '@context':       'https://schema.org',
    '@type':          'Article',
    headline:         guide.title,
    description:      guide.description,
    ...(idioma !== 'es' && { inLanguage: localeDe(idioma) }),
    datePublished:    guide.publishedAt,
    dateModified:     guide.updatedAt,
    author: { '@type': 'Person', name: guide.author },
    publisher: {
      '@type': 'Organization',
      name:    'Glynbox',
      url:     'https://www.glynbox.com',
    },
  }

  return (
    <>
      {/* JSON-LD */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <div className="min-h-screen bg-[#0A0A0F]">

        {/* Hero */}
        <div className="relative h-[420px] overflow-hidden">
          {/* La portada. Sin una propia, `/api/guias/portada` manda la imagen
              horizontal del primer título. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={guide.heroImage ?? `/api/guias/portada/${guide.slug}`}
            alt={guide.title}
            className="absolute inset-0 w-full h-full object-cover"
          />
          {/* Dark overlay for text legibility */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0F] via-black/60 to-black/30" />

          {/* Content */}
          <div className="relative h-full flex flex-col justify-end px-4 pb-10">
          <div className="max-w-3xl mx-auto w-full">
            <Link
              href="/guias"
              className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 transition-colors mb-8"
            >
              <ArrowLeft size={13} /> {tr(idioma, 'Todas las guías', 'Todos os guias', 'All guides')}
            </Link>
            <div className="flex items-center gap-2 mb-4">
              <span className="text-xs font-semibold text-[#A0A0B0] uppercase tracking-widest">
                {guide.category}
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-white leading-tight mb-4">
              {guide.title}
            </h1>
            <p className="text-[#A0A0B0] text-lg leading-relaxed mb-6 max-w-2xl">
              {guide.description}
            </p>
            <div className="flex items-center gap-3 text-xs text-zinc-500">
              <span>{tr(idioma, 'por', 'por', 'by')} <strong className="text-zinc-300">{guide.author}</strong></span>
              <span>·</span>
              <span>{date}</span>
              <span>·</span>
              <span>{guide.movies.length} {tr(idioma, 'películas', guide.movies.every(m => m.mediaType === 'tv') ? 'séries' : 'filmes', 'movies')}</span>
            </div>
            <div className="mt-5 flex items-center gap-5">
              <CompartirHistoria
                que="guia"
                contenido={guide.slug}
                desde="guia"
                // `v` cambia con cada edición: la imagen se cachea un día.
                imagen={`/api/share/guia/${guide.slug}?jpg=1&v=${encodeURIComponent(guide.updatedAt)}${tr(idioma, '', '&lang=pt', '&lang=en')}`}
                mensaje={tr(idioma, `Mirá la guía "${guide.title}" en Glynbox`, `Veja o guia "${guide.title}" no Glynbox`, `Check out the guide "${guide.title}" on Glynbox`)}
                etiqueta={tr(idioma, 'Compartir guía', 'Compartilhar guia', 'Share guide')}
                // Sin `/pt`: esos links no abren la app. A quien usa la web en portugués, la web lo pasa sola.
                copiar={`https://www.glynbox.com/guias/${guide.slug}`}
              />
              <CantidadComentarios slug={guide.slug} />
            </div>
          </div>
          </div>
        </div>

        {/* Content */}
        <div className="max-w-3xl mx-auto px-4 py-10">
          <article className="
            prose prose-invert max-w-none
            prose-headings:text-white prose-headings:font-bold
            prose-h2:text-xl prose-h2:mt-10 prose-h2:mb-4
            prose-h3:text-base prose-h3:mt-6 prose-h3:mb-3
            prose-p:text-zinc-300 prose-p:leading-relaxed prose-p:my-3
            prose-strong:text-white
            prose-a:text-[#FFFD02] prose-a:no-underline hover:prose-a:underline
            prose-blockquote:border-l-[#FFFD02] prose-blockquote:text-zinc-400
            prose-ul:text-zinc-300 prose-li:my-1
          ">
            <MDXContent components={(idioma === 'es' ? MDX_COMPONENTS : mdxEn(idioma)) as Record<string, unknown>} />
          </article>

          {/* Tags */}
          <div className="mt-12 pt-8 border-t border-[#2A2A3A]">
            <div className="flex flex-wrap gap-2 mb-8">
              {guide.tags.map(tag => (
                <span key={tag} className="text-xs bg-[#13131A] border border-[#2A2A3A] text-zinc-500 px-3 py-1 rounded-full">
                  #{tag}
                </span>
              ))}
            </div>

            {/* CTA */}
            <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-6 flex flex-col sm:flex-row items-center gap-4">
              <div className="flex-1">
                <p className="text-sm font-semibold text-white mb-1">{tr(idioma, '¿Te gustó esta guía?', 'Gostou deste guia?', 'Did you like this guide?')}</p>
                <p className="text-xs text-zinc-500">
                  {tr(
                    idioma,
                    'Llevalas a tu perfil: marcá las que ya viste, ponelas en tu lista, escribí reseñas.',
                    'Leve os títulos para o seu perfil: marque os que já viu, coloque na sua lista, escreva resenhas.',
                    "Take it to your profile: mark the ones you've seen, add them to your watchlist, write reviews.",
                  )}
                </p>
              </div>
              <div className="flex gap-3 shrink-0">
                <Link
                  href="/auth"
                  className="text-sm font-semibold bg-[#FFFD02] hover:bg-[#E5EB00] text-black px-4 py-2 rounded-lg transition-colors"
                >
                  {tr(idioma, 'Crear cuenta gratis', 'Criar conta grátis', 'Create a free account')}
                </Link>
                <Link
                  href="/importar"
                  className="text-sm font-medium bg-[#1C1C27] hover:bg-zinc-700 border border-[#2A2A3A] text-zinc-300 px-4 py-2 rounded-lg transition-colors"
                >
                  {tr(idioma, 'Importar de Letterboxd', 'Importar do Letterboxd', 'Import from Letterboxd')}
                </Link>
              </div>
            </div>
          </div>

          {/* Comentarios, al final de la guía. */}
          <div className="mt-12">
            <ComentariosHilo tipo="guide" destino={guide.slug} tituloDestino={guide.title} />
          </div>
        </div>
      </div>
    </>
  )
}
