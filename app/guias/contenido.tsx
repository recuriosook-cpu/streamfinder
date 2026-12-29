import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'
import Link from '@/components/Enlace'
import { getAllGuides } from '@/lib/guides'
import { alternativasDe, conIdioma, localeDe, tr, localeOg, type Idioma } from '@/lib/idioma'

export function metadataGuias(idioma: Idioma): Metadata {
  const title = tr(idioma, 'Guías de cine y series — Glynbox', 'Guias de filmes e séries — Glynbox', 'Movie and TV Guides — Glynbox')
  const description = tr(
    idioma,
    'Guías editoriales curadas: las mejores películas argentinas, cine coreano, Studio Ghibli, Marvel y más recomendaciones por @Ferlageok.',
    'Guias editoriais com curadoria: os melhores filmes argentinos, cinema coreano, Studio Ghibli, Marvel e mais recomendações do @Ferlageok.',
    'Curated editorial guides: the best Argentine movies, Korean cinema, Studio Ghibli, Marvel, and more recommendations from @Ferlageok.',
  )
  const url = `https://www.glynbox.com${conIdioma(idioma, '/guias')}`
  return {
    title,
    description,
    itunes: itunesPara('/guias'),
    openGraph: {
      title,
      description,
      url,
      ...localeOg(idioma),
      images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: tr(idioma, 'Glynbox Guías', 'Glynbox Guias', 'Glynbox Guides') }],
    },
    twitter: { card: 'summary_large_image', title, description },
    alternates: { canonical: url, languages: alternativasDe('/guias') },
  }
}

const CATEGORY_COLORS: Record<string, string> = {
  'Cine por país':      'bg-blue-900/40 text-blue-300',
  'Cine de animación':  'bg-purple-900/40 text-purple-300',
  'Sagas y universos':  'bg-red-900/40 text-red-300',
  'Streaming':          'bg-green-900/40 text-green-300',
  'Cinema por país':    'bg-blue-900/40 text-blue-300',
  'Cinema de animação': 'bg-purple-900/40 text-purple-300',
  'Sagas e universos':  'bg-red-900/40 text-red-300',
  'World Cinema':       'bg-blue-900/40 text-blue-300',
  'Animation':          'bg-purple-900/40 text-purple-300',
  'Franchises and Universes': 'bg-red-900/40 text-red-300',
}

/** El índice de guías, en castellano (`/guias`), en portugués (`/pt/guias`) o en inglés (`/en/guias`). */
export default function ContenidoGuias({ idioma }: { idioma: Idioma }) {
  const guides = getAllGuides(idioma)

  return (
    <div className="min-h-screen bg-[#0A0A0F]">
      <div className="max-w-5xl mx-auto px-4 py-12">

        {/* Header */}
        <div className="mb-12">
          <p className="text-[#FFFD02] text-xs font-semibold uppercase tracking-widest mb-3">Editorial</p>
          <h1 className="text-4xl font-black text-white mb-4">{tr(idioma, 'Guías de cine y series', 'Guias de filmes e séries', 'Movie and TV guides')}</h1>
          <p className="text-[#A0A0B0] text-lg max-w-2xl leading-relaxed">
            {tr(
              idioma,
              'Guías curadas para descubrir, ordenar y profundizar en el cine que vale la pena. Sin algoritmos, sin listas genéricas: criterio editorial con voz propia.',
              'Guias com curadoria para descobrir, organizar e se aprofundar no cinema que vale a pena. Sem algoritmos, sem listas genéricas: critério editorial com voz própria.',
              'Curated guides to help you discover, put in order, and dig into movies worth your time. No algorithms, no generic lists: just editorial judgment with a voice of its own.',
            )}
          </p>
        </div>

        {/* Guides grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {guides.map(guide => {
            const categoryStyle = CATEGORY_COLORS[guide.category] ?? 'bg-zinc-800 text-zinc-300'
            const date = new Date(guide.publishedAt).toLocaleDateString(localeDe(idioma), {
              day: 'numeric', month: 'long', year: 'numeric',
            })
            return (
              <Link
                key={guide.slug}
                href={`/guias/${guide.slug}`}
                className="group bg-[#13131A] border border-[#2A2A3A] rounded-2xl overflow-hidden hover:border-[#FFFD02]/40 transition-all"
              >
                {/* Hero placeholder */}
                <div
                  className="h-36 flex items-end p-5"
                  style={{ background: `linear-gradient(135deg, ${guide.heroColor ?? '#1a1a2e'} 0%, #13131A 100%)` }}
                >
                  <span className={`text-[10px] font-semibold px-2.5 py-1 rounded-full ${categoryStyle}`}>
                    {guide.category}
                  </span>
                </div>

                {/* Content */}
                <div className="p-5">
                  <h2 className="text-base font-bold text-white group-hover:text-[#FFFD02] transition-colors leading-snug mb-2">
                    {guide.title}
                  </h2>
                  <p className="text-sm text-zinc-500 leading-relaxed line-clamp-2 mb-4">
                    {guide.description}
                  </p>

                  {/* Tags */}
                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {guide.tags.slice(0, 3).map(tag => (
                      <span key={tag} className="text-[10px] bg-[#1C1C27] text-zinc-500 px-2 py-0.5 rounded-full">
                        #{tag}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-zinc-600">
                    <span>{tr(idioma, 'por', 'por', 'by')} {guide.author}</span>
                    <span>{date}</span>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>

        {guides.length === 0 && (
          <div className="text-center py-20">
            <p className="text-zinc-500">{tr(idioma, 'No hay guías disponibles todavía.', 'Ainda não há guias disponíveis.', 'No guides available yet.')}</p>
          </div>
        )}
      </div>
    </div>
  )
}
