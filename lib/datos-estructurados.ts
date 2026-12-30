/**
 * Datos estructurados (schema.org, JSON-LD) de las fichas.
 *
 * La nota que va en `aggregateRating` es sólo la de Glynbox: Google no admite
 * publicar como propias notas tomadas de otro sitio (la de TMDB se sacó por
 * eso). Y sólo con `MIN_NOTAS_INDEXABLE` o más, para no mostrar un 5/5 de un
 * voto. Son las calificaciones reales (sin los toques del onboarding ni del
 * modo deslizar, ver `ficha_glynbox`), las mismas que muestra la página.
 */

import { textoDeResena } from '@/lib/ferlage'
import { MIN_NOTAS_INDEXABLE } from '@/lib/ficha-indexable'
import { conIdioma, rutaFicha, rutaTemporada, tr, type Idioma } from '@/lib/idioma'

import { fotoUrl, rutaEtiqueta } from '@/lib/noticias'
import type { NoticiaPublica } from '@/lib/noticias-publicas'

const BASE = 'https://www.glynbox.com'

/** `inLanguage`: en castellano no va, como siempre. */
const enIdioma = (idioma: Idioma | undefined) => tr(idioma ?? 'es', undefined, 'pt-BR', 'en')

type JsonLd = Record<string, unknown>
interface Persona { id: number; name: string }
interface Nota { avg: number; count: number }

/** Sin las claves vacías: `undefined`, `[]` y `''` no aportan y ensucian el JSON. */
function limpio(o: JsonLd): JsonLd {
  return Object.fromEntries(Object.entries(o).filter(([, v]) =>
    v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)))
}

function notaLD(nota: Nota | null | undefined): JsonLd | undefined {
  if (!nota || nota.count < MIN_NOTAS_INDEXABLE) return undefined
  return {
    '@type': 'AggregateRating',
    ratingValue: Math.round(nota.avg * 10) / 10,
    ratingCount: nota.count,
    bestRating: 5,
    worstRating: 0.5,
  }
}

/** Una reseña de Glynbox tal como la muestra la ficha (`ReviewsSection`). */
interface ResenaLD {
  id: string
  user_id: string
  rating: number | null
  body: string | null
  body_en?: string | null
  body_pt?: string | null
  has_spoiler?: boolean | null
  created_at: string
  profile: { username: string | null; display_name: string | null }
}

/**
 * Las reseñas para `review`. Reglas de Google para fragmentos de reseñas:
 * tienen que estar visibles en la página y tener autor. Por eso van sólo las
 * que la ficha manda escritas en el HTML, con texto y con puntaje, y no las
 * marcadas con spoiler (la página tapa el texto hasta que se toca).
 */
function resenasLD(resenas: ResenaLD[] | null | undefined, idioma: Idioma = 'es'): JsonLd[] | undefined {
  const salida = (resenas ?? [])
    .filter(r => r.rating != null && r.rating > 0 && !r.has_spoiler && r.profile.username)
    .map(r => {
      // La de @Ferlageok, traducida en las fichas en inglés y en portugués.
      const texto = textoDeResena(r, idioma)?.trim()
      if (!texto) return null
      return limpio({
        '@type': 'Review',
        author: { '@type': 'Person', name: r.profile.display_name || r.profile.username, url: `${BASE}${conIdioma(idioma, `/usuario/${encodeURIComponent(r.profile.username!)}`)}` },
        datePublished: r.created_at.slice(0, 10),
        reviewBody: texto,
        reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 0.5 },
        url: `${BASE}${conIdioma(idioma, `/review/${r.id}`)}`,
      })
    })
    .filter((r): r is JsonLd => r !== null)
  return salida.length ? salida : undefined
}

const persona = (ruta: 'actor' | 'director', idioma: Idioma = 'es') => (p: Persona): JsonLd =>
  ({ '@type': 'Person', name: p.name, url: `${BASE}${conIdioma(idioma, `/${ruta}/${p.id}`)}` })

/** Minutos a duración ISO 8601: 148 → "PT2H28M". */
function duracion(min: number | null | undefined): string | undefined {
  if (!min || min <= 0) return undefined
  const h = Math.floor(min / 60), m = min % 60
  return `PT${h ? `${h}H` : ''}${m ? `${m}M` : ''}`
}

const poster = (path: string | null | undefined) => (path ? `https://image.tmdb.org/t/p/w500${path}` : undefined)

export function peliculaLD(o: {
  id: number
  idioma?: Idioma
  titulo: string
  tituloOriginal?: string | null
  sinopsis?: string | null
  posterPath?: string | null
  estreno?: string | null
  minutos?: number | null
  generos: string[]
  directores: Persona[]
  actores: Persona[]
  imdbId?: string | null
  nota?: Nota | null
  resenas?: ResenaLD[] | null
}): JsonLd {
  return limpio({
    '@context': 'https://schema.org',
    '@type': 'Movie',
    name: o.titulo,
    alternateName: o.tituloOriginal ?? undefined,
    url: `${BASE}${rutaFicha(o.idioma ?? 'es', 'movie', o.id)}`,
    inLanguage: enIdioma(o.idioma),
    description: o.sinopsis ?? undefined,
    image: poster(o.posterPath),
    datePublished: o.estreno || undefined,
    duration: duracion(o.minutos),
    genre: o.generos,
    director: o.directores.map(persona('director', o.idioma)),
    actor: o.actores.slice(0, 5).map(persona('actor', o.idioma)),
    sameAs: o.imdbId ? [`https://www.imdb.com/title/${o.imdbId}/`] : undefined,
    aggregateRating: notaLD(o.nota),
    review: resenasLD(o.resenas, o.idioma),
  })
}

export function serieLD(o: {
  id: number
  idioma?: Idioma
  titulo: string
  tituloOriginal?: string | null
  sinopsis?: string | null
  posterPath?: string | null
  inicio?: string | null
  generos: string[]
  creadores: Persona[]
  actores: Persona[]
  temporadas?: number | null
  episodios?: number | null
  imdbId?: string | null
  nota?: Nota | null
  resenas?: ResenaLD[] | null
}): JsonLd {
  return limpio({
    '@context': 'https://schema.org',
    '@type': 'TVSeries',
    name: o.titulo,
    alternateName: o.tituloOriginal ?? undefined,
    url: `${BASE}${rutaFicha(o.idioma ?? 'es', 'tv', o.id)}`,
    inLanguage: enIdioma(o.idioma),
    description: o.sinopsis ?? undefined,
    image: poster(o.posterPath),
    startDate: o.inicio || undefined,
    genre: o.generos,
    // Los creadores no tienen página de director: van sin `url`.
    creator: o.creadores.map(p => ({ '@type': 'Person', name: p.name })),
    actor: o.actores.slice(0, 5).map(persona('actor', o.idioma)),
    numberOfSeasons: o.temporadas || undefined,
    numberOfEpisodes: o.episodios || undefined,
    sameAs: o.imdbId ? [`https://www.imdb.com/title/${o.imdbId}/`] : undefined,
    aggregateRating: notaLD(o.nota),
    review: resenasLD(o.resenas, o.idioma),
  })
}

export function temporadaLD(o: {
  serieId: number
  idioma?: Idioma
  serie: string
  numero: number
  nombre: string
  sinopsis?: string | null
  posterPath?: string | null
  inicio?: string | null
  episodios: { numero: number; nombre: string | null }[]
}): JsonLd {
  return limpio({
    '@context': 'https://schema.org',
    '@type': 'TVSeason',
    name: o.nombre,
    seasonNumber: o.numero,
    url: `${BASE}${rutaTemporada(o.idioma ?? 'es', o.serieId, o.numero)}`,
    inLanguage: enIdioma(o.idioma),
    description: o.sinopsis ?? undefined,
    image: poster(o.posterPath),
    startDate: o.inicio || undefined,
    numberOfEpisodes: o.episodios.length || undefined,
    partOfSeries: { '@type': 'TVSeries', name: o.serie, url: `${BASE}${rutaFicha(o.idioma ?? 'es', 'tv', o.serieId)}` },
    episode: o.episodios.map(e => limpio({ '@type': 'TVEpisode', episodeNumber: e.numero, name: e.nombre ?? undefined })),
  })
}

const TIPO_LD = { movie: 'Movie', tv: 'TVSeries', person: 'Person' } as const

export function noticiaLD(n: NoticiaPublica): JsonLd {
  const url = `${BASE}/noticias/${n.slug}`
  return limpio({
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: n.titulo,
    description: n.bajada,
    image: [fotoUrl(n.foto, 'original')],
    datePublished: n.publicadaEn,
    dateModified: n.actualizadaEn,
    inLanguage: 'es-AR',
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    author: { '@type': 'Person', name: 'Fer Lage', url: `${BASE}/usuario/Ferlageok` },
    publisher: { '@type': 'Organization', name: 'Glynbox', url: BASE, logo: { '@type': 'ImageObject', url: `${BASE}/logo.png` } },
    about: n.etiquetas.map(e => ({ '@type': TIPO_LD[e.tipo], name: e.nombre, url: `${BASE}${rutaEtiqueta(e)}` })),
    citation: n.fuenteUrl,
  })
}

/** Las migas de pan: las mismas que muestra `Breadcrumb` en la página. */
export function migasLD(items: { nombre: string; ruta: string }[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.nombre, item: `${BASE}${it.ruta}` })),
  }
}

/** Para `<script type="application/ld+json">`: sin `<` crudo, que cerraría el script si un texto trae "</script>". */
export function ldJson(datos: JsonLd | JsonLd[]): string {
  return JSON.stringify(datos).replace(/</g, '\\u003c')
}
