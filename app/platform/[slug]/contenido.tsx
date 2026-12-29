import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { alternativasDe, idiomaTmdb, paisDeFicha, tr, localeOg, type Idioma } from '@/lib/idioma'
import { ALL_PLATFORMS } from '@/lib/providers'
import {
  getProviderTopMovies,
  getProviderTopTV,
  getProviderCatalog,
} from '@/lib/tmdb'
import PlatformPageClient, { type CatalogItem } from '@/components/PlatformPageClient'
import { idDeSlug, plataformaDeId, plataformasDelPais } from '@/lib/plataformas-pais'
import { nombresDeProveedores } from '@/lib/nombres-plataformas'

/** El catálogo de una plataforma, en castellano, en portugués o en inglés. */
export interface Props {
  params: Promise<{ slug: string }>
}

/** Título y canonical propios: antes heredaba los de la portada. */
export async function metadataPlataforma({ params }: Props, idioma: Idioma): Promise<Metadata> {
  const { slug } = await params
  const conocida = ALL_PLATFORMS.find(p => p.slug === slug)
  const idSlug = conocida ? conocida.id : idDeSlug(slug)
  const nombre = conocida?.name ?? (idSlug === null ? null : (await nombresDeProveedores()).get(idSlug)?.nombre)
  if (!nombre) return {}
  const ruta = `/platform/${encodeURIComponent(slug)}`
  const url = `https://www.glynbox.com${tr(idioma, '', '/pt', '/en')}${ruta}`
  const title = tr(idioma, `Qué ver en ${nombre}: películas y series — Glynbox`, `${nombre}: o que ver em filmes e séries — Glynbox`, `What to Watch on ${nombre}: Movies and TV Shows — Glynbox`)
  const description = tr(
    idioma,
    `Las películas y series más vistas y los estrenos de ${nombre}, con reseñas y calificaciones de la comunidad de Glynbox.`,
    `Os filmes e séries mais vistos e as estreias da plataforma ${nombre}, com resenhas e notas da comunidade do Glynbox.`,
    `The most watched movies and shows and the latest releases on ${nombre}, with reviews and ratings from the Glynbox community.`,
  )
  return {
    title,
    description,
    alternates: { canonical: url, languages: alternativasDe(ruta) },
    ...(idioma !== 'es' ? { openGraph: { type: 'website', ...localeOg(idioma), siteName: 'Glynbox', url, title, description, images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }] } } : {}),
  }
}

interface RawItem {
  id: number
  title?: string
  name?: string
  poster_path: string | null
  vote_average: number
  release_date?: string
  first_air_date?: string
}

export default async function ContenidoPlataforma({ params, idioma }: Props & { idioma: Idioma }) {
  const { slug } = await params

  // Las conocidas tienen slug propio; las demás ("hulu-15") llevan el id de TMDB.
  // De una que no existe en TMDB no se inventa una página.
  const conocida = ALL_PLATFORMS.find(p => p.slug === slug)
  const idSlug = conocida ? conocida.id : idDeSlug(slug)
  if (idSlug === null) notFound()
  const delCatalogo = conocida ? null : (await nombresDeProveedores()).get(idSlug)
  if (!conocida && !delCatalogo) notFound()
  const platform = conocida ?? { id: idSlug, slug, name: delCatalogo!.nombre, color: '#2A2A3A', fallbackLogoPath: delCatalogo!.logoPath }

  // Esta parte se arma de una vez para todos, con Argentina (Brasil en portugués); el país elegido lo
  // aplica `PlatformPageClient`.
  const pais = paisDeFicha(idioma)
  const lenguaje = idiomaTmdb(idioma)
  const enElPais = plataformaDeId(await plataformasDelPais(pais).catch(() => []), platform.id)
  const ids = enElPais?.ids.join('|') ?? platform.id
  const [topMoviesData, topTVData, catalogMoviesData, catalogTVData] =
    await Promise.all([
      getProviderTopMovies(ids, pais, lenguaje),
      getProviderTopTV(ids, pais, lenguaje),
      getProviderCatalog(ids, 'movie', 1, pais, lenguaje),
      getProviderCatalog(ids, 'tv', 1, pais, lenguaje),
    ])

  const logoPath: string | null = enElPais?.logoPath ?? platform.fallbackLogoPath ?? null

  const topMovies: RawItem[] = (topMoviesData.results ?? []).slice(0, 10)
  const topTV: RawItem[]     = (topTVData.results ?? []).slice(0, 10)

  const catalogMovies: CatalogItem[] = (catalogMoviesData.results ?? []).map((m: RawItem) => ({
    ...m, _mediaType: 'movie',
  }))
  const catalogTV: CatalogItem[] = (catalogTVData.results ?? []).map((t: RawItem) => ({
    ...t, _mediaType: 'tv',
  }))

  const catalog: CatalogItem[] = [...catalogMovies, ...catalogTV].sort((a, b) => {
    const dateA = a.release_date ?? a.first_air_date ?? ''
    const dateB = b.release_date ?? b.first_air_date ?? ''
    return dateB.localeCompare(dateA)
  })

  return (
    <PlatformPageClient
      platform={{ id: platform.id, slug: platform.slug, name: enElPais?.name ?? platform.name, color: platform.color }}
      logoPath={logoPath}
      topMovies={topMovies}
      topTV={topTV}
      catalog={catalog}
    />
  )
}
