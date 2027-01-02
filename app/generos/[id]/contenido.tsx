import type { Metadata } from 'next'
import { fetchTmdb } from '@/lib/tmdb-castellano'
import { itunesPara } from '@/lib/tiendas'
import { notFound } from 'next/navigation'
import GenreClient, { type InicialGenero, type MediaItem } from './client'
import { alternativasDe, idiomaTmdb, paisDeFicha, tr, localeOg, type Idioma } from '@/lib/idioma'
import { GENRE_NAMES, nombreGenero } from './genre-constants'

/** La página de un género en castellano (`/generos/[id]`) o en portugués (`/pt/generos/[id]`). */
export interface Props {
  params: Promise<{ id: string }>
}

export async function metadataGenero({ params }: Props, idioma: Idioma): Promise<Metadata> {
  const { id } = await params
  const ruta = `/generos/${id}`
  const url = `https://www.glynbox.com${tr(idioma, '', '/pt', '/en')}${ruta}`
  const name = nombreGenero(id, idioma) || tr(idioma, 'Género', 'Gênero', 'Genre')
  const titulo = tr(idioma, `${name} — Películas y Series | Glynbox`, `${name} — Filmes e séries | Glynbox`, `${name} — Movies and TV Shows | Glynbox`)
  return {
    title: titulo,
    description: tr(
      idioma,
      `Explorá las mejores películas y series de ${name} disponibles en streaming. Descubrí títulos recomendados en Glynbox.`,
      `Explore os melhores filmes e séries de ${name} disponíveis no streaming. Descubra títulos recomendados no Glynbox.`,
      `Browse the best ${name} movies and shows available to stream. Find recommended titles on Glynbox.`,
    ),
    openGraph: {
      title: titulo,
      description: tr(idioma, `Las mejores películas y series de ${name} en Glynbox.`, `Os melhores filmes e séries de ${name} no Glynbox.`, `The best ${name} movies and shows on Glynbox.`),
      url,
      ...localeOg(idioma),
    },
    alternates: { canonical: url, ...(GENRE_NAMES[Number(id)] ? { languages: alternativasDe(ruta) } : {}) },
    itunes: itunesPara(ruta),
  }
}

/**
 * La primera página de películas y series, en el HTML: antes la pedía sólo el
 * navegador y Google veía un género sin ningún título. Mismos pedidos que
 * `GenreClient`, con el país con que se arma la página: Argentina, o Brasil en portugués.
 */
async function primeraPagina(genreId: number, idioma: Idioma): Promise<InicialGenero | undefined> {
  const key = process.env.NEXT_PUBLIC_TMDB_API_KEY
  if (!key) return undefined
  const base = `https://api.themoviedb.org/3/discover`
  try {
    const [m, t] = await Promise.all([
      fetchTmdb(`${base}/movie?api_key=${key}&with_genres=${genreId}&language=${idiomaTmdb(idioma)}&region=${paisDeFicha(idioma)}&sort_by=popularity.desc&vote_count.gte=50&page=1`, { next: { revalidate: 3600 } }).then(r => (r.ok ? r.json() : null)),
      fetchTmdb(`${base}/tv?api_key=${key}&with_genres=${genreId}&language=${idiomaTmdb(idioma)}&sort_by=popularity.desc&vote_count.gte=20&page=1`, { next: { revalidate: 3600 } }).then(r => (r.ok ? r.json() : null)),
    ])
    if (!m || !t) return undefined
    type R = { id: number; title?: string; name?: string; poster_path: string | null; vote_average: number; release_date?: string; first_air_date?: string }
    const item = (tipo: 'movie' | 'tv') => (x: R): MediaItem => ({
      id: x.id,
      title: (tipo === 'movie' ? x.title : x.name) ?? '',
      posterPath: x.poster_path,
      voteAverage: x.vote_average,
      year: ((tipo === 'movie' ? x.release_date : x.first_air_date) ?? '').slice(0, 4),
      type: tipo,
    })
    return { movies: (m.results ?? []).map(item('movie')), tvShows: (t.results ?? []).map(item('tv')) }
  } catch {
    return undefined
  }
}

export default async function ContenidoGenero({ params, idioma }: Props & { idioma: Idioma }) {
  const { id } = await params
  // Un id que no es un género: 404 (y no una página "Género" vacía que, con
  // ISR, además se guardaba por cada id que inventara un bot).
  if (!GENRE_NAMES[Number(id)]) notFound()
  return <GenreClient genreId={Number(id)} inicial={await primeraPagina(Number(id), idioma)} />
}
