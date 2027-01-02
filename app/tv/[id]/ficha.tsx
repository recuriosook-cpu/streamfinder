import { getTVDetails, originalTitleIfDifferent, getTVProviders, getTVExternalIds, getTVCredits, getBackdropUrl, getPosterUrl } from '@/lib/tmdb'
import TextoEspana from '@/components/TextoEspana'
import { fetchTmdb } from '@/lib/tmdb-castellano'
import { parseAwards } from '@/lib/omdb'
import { getOMDBRatings } from '@/lib/omdb-cache'
import { createServerClient } from '@/lib/supabase-server'
import { mediaImageUrl } from '@/lib/share-urls'
import { notFound } from 'next/navigation'
import { idDeFicha, oNoExiste } from '@/lib/ficha-id'
import { datosGlynbox, notaGlynbox, resenasIniciales, seoFicha, sinopsis } from '@/lib/ficha-datos'
import { descripcionDondeVer, descripcionDondeVerEn, descripcionDondeVerPt, disponibilidad, tituloDondeVer, tituloDondeVerEn, tituloDondeVerPt, tituloPropio } from '@/lib/donde-ver'
import { MIN_NOTAS_INDEXABLE } from '@/lib/ficha-indexable'
import LoDeGlynbox from '@/components/LoDeGlynbox'
import NoticiasCarrusel from '@/components/noticias/NoticiasCarrusel'
import { noticiasDeFicha } from '@/lib/noticias-publicas'
import { conIdioma, idiomaTmdb, rutaFicha, tr, type Idioma } from '@/lib/idioma'
import { alternativas, cantidadCorta, estadoEnPortugues, nombreGeneroFicha, nombreIdioma, nombrePaisProduccion, sinopsisEn, textosFicha } from '@/lib/ficha-idioma'
import CambiarIdioma from '@/components/CambiarIdioma'
import { ldJson, migasLD, serieLD } from '@/lib/datos-estructurados'
import DondeVer from '@/components/DondeVer'
import DondeVerOtrosPaises from '@/components/DondeVerOtrosPaises'

/**
 * La ficha de una serie, en castellano (`/tv/[id]`), en inglés (`/en/tv/[id]`) o
 * en portugués (`/pt/tv/[id]`): las tres páginas son envoltorios de esto. Ver `app/movie/[id]/ficha.tsx`.
 *
 * Sin ISR a propósito: esta ficha se cachea 24 h en la CDN de Vercel, con el
 * header `Vercel-CDN-Cache-Control` de `next.config.ts`.
 *
 * Con ISR, cada ficha nueva se guardaba en el cache durable de Vercel, que se
 * cobra por escritura (unidades de 8 KB, unas 16 por ficha). Los bots recorren
 * ids siempre distintos, así que casi todo lo guardado no se volvía a leer: en
 * septiembre de 2026 fueron 9M de unidades, $36 y el 72% de la factura, y el
 * proyecto quedó pausado por el tope de gasto. El cache de la CDN no se cobra.
 *
 * Sin `revalidate` ni `generateStaticParams` la página es dinámica. Los
 * datos de TMDB se siguen cacheando una hora en `lib/tmdb.ts`. No volver a
 * ponerle ISR sin mirar esto.
 */

import Image from 'next/image'
import Link from '@/components/Enlace'
import { Star, Tv, Calendar } from 'lucide-react'
import StreamingSection from '@/components/StreamingSection'
import PuntajeGlynbox from '@/components/PuntajeGlynbox'
import PosterAmpliado from '@/components/PosterAmpliado'
import { EpisodiosVistosProvider, ProgresoSerie } from '@/components/EpisodiosVistos'
import { hoyDeFicha } from '@/lib/estreno-pais'
import RatingsSection from '@/components/RatingsSection'
import CastCarousel from '@/components/CastCarousel'
import CrewSection from '@/components/CrewSection'
import AwardsSection from '@/components/AwardsSection'
import FavoriteButton from '@/components/FavoriteButton'
import WatchedButton from '@/components/WatchedButton'
import WatchlistButton from '@/components/WatchlistButton'
import RatingStars from '@/components/RatingStars'
import HistoryTracker from '@/components/HistoryTracker'
import ReviewsSection from '@/components/ReviewsSection'
import SeriesReviewsBlock from '@/components/SeriesReviewsBlock'
import SeasonStrip from '@/components/SeasonStrip'
import TrailerSection from '@/components/TrailerSection'
import CreatorRecommendations from '@/components/CreatorRecommendations'
import GuiasRelacionadas from '@/components/GuiasRelacionadas'
import { getCreatorRecommendations } from '@/lib/creator-recommendations'
import SimilarTitles from '@/components/SimilarTitles'
import MediaShareButton from '@/components/MediaShareButton'
import AddToListButton from '@/components/AddToListButton'
import Breadcrumb from '@/components/Breadcrumb'
import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'
import { decimal } from '@/lib/decimal'

const TMDB_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY

async function getTrailerKey(id: number, type: 'movie' | 'tv', idioma: Idioma = 'es'): Promise<string | null> {
  try {
    // En inglés, el tráiler en inglés es el primero (y el único) que se pide.
    if (idioma === 'en') {
      const r = await fetchTmdb(`https://api.themoviedb.org/3/${type}/${id}/videos?api_key=${TMDB_KEY}&language=en-US`, { next: { revalidate: 3600 } })
      if (!r.ok) return null
      const d = await r.json()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (d.results ?? []).find((v: any) => v.type === 'Trailer' && v.site === 'YouTube')?.key ?? null
    }
    const r1 = await fetchTmdb(`https://api.themoviedb.org/3/${type}/${id}/videos?api_key=${TMDB_KEY}&language=${idiomaTmdb(idioma)}`, { next: { revalidate: 3600 } })
    if (r1.ok) {
      const d1 = await r1.json()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const t1 = (d1.results ?? []).find((v: any) => v.type === 'Trailer' && v.site === 'YouTube')
      if (t1) return t1.key as string
    }
    const r2 = await fetchTmdb(`https://api.themoviedb.org/3/${type}/${id}/videos?api_key=${TMDB_KEY}&language=en-US`, { next: { revalidate: 3600 } })
    if (!r2.ok) return null
    const d2 = await r2.json()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t2 = (d2.results ?? []).find((v: any) => v.type === 'Trailer' && v.site === 'YouTube')
    return t2?.key ?? null
  } catch { return null }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getRecommendations(id: number, type: 'movie' | 'tv', idioma: Idioma = 'es'): Promise<any[]> {
  const lang = idiomaTmdb(idioma)
  try {
    const [recRes, simRes] = await Promise.all([
      fetchTmdb(`https://api.themoviedb.org/3/${type}/${id}/recommendations?api_key=${TMDB_KEY}&language=${lang}`, { next: { revalidate: 3600 } }),
      fetchTmdb(`https://api.themoviedb.org/3/${type}/${id}/similar?api_key=${TMDB_KEY}&language=${lang}`,         { next: { revalidate: 3600 } }),
    ])
    const recData = recRes.ok ? await recRes.json() : { results: [] }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recs: any[] = (recData.results ?? []).filter((r: any) => r.poster_path).slice(0, 12)
    if (recs.length >= 6) return recs
    const simData = simRes.ok ? await simRes.json() : { results: [] }
    const existing = new Set(recs.map((r: any) => r.id))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const extras: any[] = (simData.results ?? []).filter((r: any) => r.poster_path && !existing.has(r.id))
    return [...recs, ...extras].slice(0, 12)
  } catch { return [] }
}

export async function metadataSerie(rawId: string, idioma: Idioma): Promise<Metadata> {
  const en = idioma === 'en'
  const id = String(idDeFicha(rawId, n => rutaFicha(idioma, 'tv', n)))
  const show = await oNoExiste(getTVDetails(Number(id), idiomaTmdb(idioma)))
  if (!show?.name && !show?.title) notFound()
  {
    const posterUrl = show.poster_path
      ? `https://image.tmdb.org/t/p/w500${show.poster_path}`
      : 'https://www.glynbox.com/logo.png'
    const title       = show.name ?? show.title ?? tr(idioma, 'Serie', 'Série', 'Series')
    const year        = (show.first_air_date ?? '').slice(0, 4)
    // Los mismos pedidos que la página (Data Cache de TMDB y `cache()`): no se piden dos veces.
    const [providers, nota, texto, seo] = await Promise.all([
      getTVProviders(Number(id)).catch(() => null),
      notaGlynbox('tv', Number(id)).catch(() => null),
      en ? Promise.resolve(sinopsisEn(show.overview)) : sinopsis('tv', Number(id), show.overview),
      seoFicha('tv', Number(id), idioma),
    ])
    const ar          = disponibilidad(providers?.results?.AR)
    const us          = disponibilidad(providers?.results?.US)
    const br          = disponibilidad(providers?.results?.BR)
    const imagen      = mediaImageUrl('tv', id, 'link', idioma)
    const creador     = (show.created_by ?? [])[0]?.name as string | undefined
    const description = en
      ? descripcionDondeVerEn({
        titulo: title, anio: year || undefined, us, nota, resenas: seo.resenas, sinopsis: texto?.texto,
        autor: creador ? { rol: 'created by', nombre: creador } : null,
      })
      : idioma === 'pt' ? descripcionDondeVerPt({
        titulo: title, anio: year || undefined, br, nota, resenas: seo.resenas, sinopsis: texto?.texto,
        autor: creador ? { rol: 'criada por', nombre: creador } : null,
      })
      : descripcionDondeVer({
        titulo: title, anio: year || undefined, ar, nota, resenas: seo.resenas, sinopsis: texto?.texto,
        autor: creador ? { rol: 'creada por', nombre: creador } : null,
      })
    // Lo mismo que en las películas (ver `app/movie/[id]/ficha.tsx`).
    const fullTitle   = (seo.indexable && tituloPropio({ titulo: title, anio: year || undefined, nota, resenas: seo.resenas, idioma, minNotas: MIN_NOTAS_INDEXABLE }))
      || tr(idioma, tituloDondeVer(title, year || undefined, ar), tituloDondeVerPt(title, year || undefined, br), tituloDondeVerEn(title, year || undefined, us))
    const url         = `https://www.glynbox.com${rutaFicha(idioma, 'tv', id)}`
    return {
      // Sin nada propio de Glynbox: fuera del índice, pero Google sigue los links.
      ...(!seo.indexable && { robots: { index: false, follow: true } }),
      title:       fullTitle,
      description,
      openGraph: {
        title,
        description,
        // La vista previa de glynbox.com (póster, título, año, puntaje), la
        // misma que genera /api/share. El póster suelto queda de respaldo.
        images:      [
          { url: imagen, width: 1200, height: 630, alt: title },
          { url: posterUrl, width: 500, height: 750, alt: title },
        ],
        url,
        type:        'video.tv_show',
        siteName:    'Glynbox',
        ...(idioma !== 'es' && { locale: en ? 'en_US' : 'pt_BR' }),
      },
      twitter: {
        card:        'summary_large_image',
        title:       `${title} — Glynbox`,
        description,
        images:      [imagen],
      },
      // Cada versión con su canonical; hreflang sólo entre las indexables.
      alternates: { canonical: url, ...(seo.idiomas.length > 0 && { languages: alternativas('tv', id, seo.idiomas) }) },
      itunes: itunesPara(`/tv/${id}`),
    }
  }
}

export default async function FichaSerie({ rawId, idioma }: { rawId: string; idioma: Idioma }) {
  const en = idioma === 'en'
  const t = textosFicha(idioma)
  const numId = idDeFicha(rawId, n => rutaFicha(idioma, 'tv', n))
  // Todo junto en `oNoExiste`: si la serie no existe, los créditos y las
  // plataformas también dan 404, y cualquiera de ellos puede llegar primero.
  const [show, watchData, externalIds, credits, trailerKey, similar] = await oNoExiste(Promise.all([
    getTVDetails(numId, idiomaTmdb(idioma)),
    getTVProviders(numId),
    getTVExternalIds(numId),
    getTVCredits(numId, idiomaTmdb(idioma)),
    getTrailerKey(numId, 'tv', idioma),
    getRecommendations(numId, 'tv', idioma),
  ]))
  // Responde 404 (con `not-found.tsx`), no 200: si no, Google la cuenta como
  // una página más, igual a todas las demás que no existen.
  if (!show || show.success === false || (!show.name && !show.title)) notFound()

  const supabase = createServerClient()
  const [omdb, propio, creatorRecs, nota, resenas, texto, tituloGuardado, noticias] = await Promise.all([
    getOMDBRatings(externalIds?.imdb_id),
    datosGlynbox('tv', numId).catch(() => null),
    getCreatorRecommendations(supabase, 'tv', numId),
    // Si Supabase falla, la ficha sale igual y el navegador lo pide como antes.
    notaGlynbox('tv', numId).catch(() => null),
    resenasIniciales('tv', numId).catch(() => null),
    en ? Promise.resolve(sinopsisEn(show.overview)) : sinopsis('tv', numId, show.overview),
    // Lo que se guarda (favoritos, vistas, historial) va siempre con el título en
    // castellano, como en el resto del sitio. En los otros, un pedido más (cacheado).
    idioma !== 'es' ? getTVDetails(numId).then(s => (s?.name as string) || show.name).catch(() => show.name as string) : Promise.resolve(show.name as string),
    // Las noticias son sólo en castellano.
    idioma === 'es' ? noticiasDeFicha('tv', numId) : [],
  ])

  const watchedCount = propio?.vistas ?? null

  // Cast: top 10
  const cast = (credits.cast ?? [])
    .slice(0, 10)
    .map((p: { id: number; name: string; character: string; profile_path: string | null }) => ({
      id: p.id,
      name: p.name,
      character: p.character,
      profilePath: p.profile_path,
    }))

  // Crew: creators from show details (already in getTVDetails response)
  const creators = (show.created_by ?? [])
    .map((p: { id: number; name: string; profile_path: string | null }) => ({
      id: p.id,
      name: p.name,
      job: t.creador,
      profilePath: p.profile_path,
    }))

  const parsedAwards = parseAwards(omdb.awards)

  const allProviders = watchData?.results ?? {}
  const originalTitle = originalTitleIfDifferent(show.name, show.original_name)
  const backdrop = getBackdropUrl(show.backdrop_path)
  const genreIds: number[] = show.genres?.map((g: { id: number }) => g.id) ?? []

  const LANG_ES: Record<string, string> = {
    en: 'Inglés', es: 'Español', fr: 'Francés', de: 'Alemán', it: 'Italiano',
    ja: 'Japonés', ko: 'Coreano', zh: 'Chino', pt: 'Portugués', ru: 'Ruso',
    ar: 'Árabe', hi: 'Hindi', tr: 'Turco', sv: 'Sueco', da: 'Danés',
  }
  const idiomaOriginal = (code: string) => (idioma === 'es' ? LANG_ES[code] : nombreIdioma(code, idioma)) ?? code.toUpperCase()

  // La nota es la de Glynbox (no la de TMDB): ver `lib/datos-estructurados.ts`.
  const jsonLd = [
    serieLD({
      id: show.id,
      idioma,
      titulo: show.name,
      tituloOriginal: originalTitle,
      sinopsis: texto?.texto,
      posterPath: show.poster_path,
      inicio: show.first_air_date,
      generos: (show.genres ?? []).map((g: { id: number; name: string }) => nombreGeneroFicha(g, idioma)),
      creadores: creators,
      actores: cast,
      temporadas: show.number_of_seasons,
      episodios: show.number_of_episodes,
      imdbId: externalIds?.imdb_id,
      nota,
      // Las mismas que salen escritas en la página (`ReviewsSection`).
      resenas: resenas?.reviews,
    }),
    migasLD([{ nombre: t.queVer, ruta: conIdioma(idioma, '/que-ver') }, { nombre: show.name, ruta: rutaFicha(idioma, 'tv', show.id) }]),
  ]

  return (
    <div className="min-h-screen" lang={en ? 'en' : undefined}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }}
      />
      <HistoryTracker
        mediaId={show.id}
        mediaType="tv"
        title={tituloGuardado}
        posterPath={show.poster_path}
      />

      {backdrop && (
        <div className="relative h-64 sm:h-80 md:h-[500px] w-full overflow-hidden">
          <Image src={backdrop} alt={show.name} fill className="object-cover object-top" priority />
          <div className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, rgba(10,10,15,0) 0%, rgba(10,10,15,0.35) 45%, rgba(10,10,15,0.95) 80%, #0A0A0F 100%)' }} />
        </div>
      )}

      <div className="max-w-5xl mx-auto px-4 pb-10 relative z-10" style={{ marginTop: backdrop ? '-130px' : '24px' }}>
        <Breadcrumb items={[
          { label: t.queVer, href: '/que-ver' },
          { label: show.name ?? show.title ?? t.serie },
        ]} />
        <CambiarIdioma />

        <div className="flex flex-col md:flex-row gap-6 md:gap-8">
          <div className="shrink-0 flex justify-center md:justify-start">
            {show.poster_path ? (
              // Mismo póster y mismo `alt` que antes; tocarlo lo amplía.
              <PosterAmpliado
                posterPath={show.poster_path}
                titulo={show.name}
                className="relative w-40 sm:w-48 md:w-56 aspect-[2/3] rounded-xl overflow-hidden bg-[#1C1C27] shadow-2xl ring-1 ring-white/10"
              >
                <Image src={getPosterUrl(show.poster_path, 'w342')} alt={show.name} fill className="object-cover" />
              </PosterAmpliado>
            ) : (
              <div className="relative w-40 sm:w-48 md:w-56 aspect-[2/3] rounded-xl overflow-hidden bg-[#1C1C27] shadow-2xl ring-1 ring-white/10">
                <div className="w-full h-full flex items-center justify-center text-zinc-600 text-sm text-center px-2">{t.sinImagen}</div>
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-2 text-white"><TextoEspana tipo="tv" id={show.id} que="titulo">{show.name}</TextoEspana></h1>
            {originalTitle && (
              <p className="-mt-1 mb-3 text-xs text-zinc-500">{t.tituloOriginal}{originalTitle}</p>
            )}
            {show.tagline && <p className="text-[#A0A0B0] italic mb-3 text-sm">{show.tagline}</p>}

            <div className="flex flex-wrap gap-3 text-sm text-[#A0A0B0] mb-3">
              {show.vote_average > 0 && (
                <span className="flex items-center gap-1">
                  <Star size={14} className="text-yellow-400" fill="currentColor" />
                  {decimal(show.vote_average, idioma, 1)} / 10
                </span>
              )}
              {show.number_of_seasons > 0 && (
                <span className="flex items-center gap-1">
                  <Tv size={14} />
                  {t.temporadas(show.number_of_seasons)}
                  {show.number_of_episodes > 0 && ` · ${show.number_of_episodes} ep.`}
                </span>
              )}
              {show.first_air_date && (
                <span className="flex items-center gap-1">
                  <Calendar size={14} />
                  {show.first_air_date.slice(0, 4)}
                </span>
              )}
              {show.status && (
                <span className={`text-xs px-2 py-0.5 rounded-full ${
                  show.status === 'Ended' || show.status === 'Canceled'
                    ? 'bg-red-900/50 text-red-300'
                    : 'bg-[#FFFD02]/10 text-[#FFFD02]'
                }`}>
                  {en ? (show.status === 'Returning Series' ? 'Airing' : show.status)
                    : idioma === 'pt' ? estadoEnPortugues(show.status, 'tv')
                    : show.status === 'Returning Series' ? 'En emisión'
                    : show.status === 'Ended' ? 'Finalizada'
                    : show.status === 'Canceled' ? 'Cancelada'
                    : show.status}
                </span>
              )}
            </div>

            <PuntajeGlynbox nota={nota} titulo={show.name} idioma={idioma} />

            {show.genres?.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-3">
                {show.genres.map((g: { id: number; name: string }) => (
                  <Link
                    key={g.id}
                    href={`/generos/${g.id}`}
                    className="text-xs bg-[#1C1C27] hover:bg-zinc-700 text-zinc-300 hover:text-white px-2 py-1 rounded-full transition-colors"
                  >
                    {nombreGeneroFicha(g, idioma)}
                  </Link>
                ))}
              </div>
            )}

            {/* Temporadas arriba, visibles sin scrollear: cada una lleva a su
                página, con episodios, tu nota y las reseñas de la temporada. */}
            {/* Sólo con sesión y algún capítulo marcado; si no, no ocupa lugar. */}
            <EpisodiosVistosProvider serieId={show.id}>
              <ProgresoSerie seasons={show.seasons} />
            </EpisodiosVistosProvider>
            <SeasonStrip seriesId={show.id} seasons={show.seasons} idioma={idioma} />

            {texto && (
              <div className="mb-6">
                <h2 className="text-lg font-semibold mb-2">{t.sinopsis}</h2>
                {/* En inglés sólo cuando TMDB no tiene sinopsis en el idioma de la ficha. */}
                <p className="text-zinc-300 leading-relaxed" lang={texto.ingles ? 'en' : undefined}><TextoEspana tipo="tv" id={show.id} que="sinopsis">{texto.texto}</TextoEspana></p>
              </div>
            )}

            {/* Extended info grid */}
            {(show.original_language || show.production_countries?.length > 0 || show.networks?.length > 0 || watchedCount) && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-xs mb-4 py-3 border-t border-[#2A2A3A]">
                {show.original_language && (
                  <div>
                    <p className="text-[#A0A0B0]">{t.idioma}</p>
                    <p className="text-white font-medium mt-0.5">{idiomaOriginal(show.original_language)}</p>
                  </div>
                )}
                {show.production_countries?.length > 0 && (
                  <div>
                    <p className="text-[#A0A0B0]">{t.pais}</p>
                    <p className="text-white font-medium mt-0.5">
                      {(show.production_countries as { iso_3166_1?: string; name: string }[]).slice(0, 2).map(c => nombrePaisProduccion(c, idioma)).join(', ')}
                    </p>
                  </div>
                )}
                {show.networks?.length > 0 && (
                  <div>
                    <p className="text-[#A0A0B0]">{t.red}</p>
                    <p className="text-white font-medium mt-0.5">{(show.networks as { name: string }[]).slice(0,2).map(n => n.name).join(', ')}</p>
                  </div>
                )}
                {watchedCount != null && watchedCount > 0 && (
                  <div>
                    <p className="text-[#A0A0B0]">{t.enGlynbox}</p>
                    <p className="text-white font-medium mt-0.5">{t.laVieron(cantidadCorta(watchedCount, idioma))}</p>
                  </div>
                )}
              </div>
            )}

            {/* Action buttons */}
            <div className="grid grid-cols-2 sm:flex sm:flex-row sm:flex-wrap gap-2 sm:gap-3 mb-4">
              <FavoriteButton
                mediaId={show.id}
                mediaType="tv"
                title={tituloGuardado}
                posterPath={show.poster_path}
                genreIds={genreIds}
                seasonsCount={show.number_of_seasons}
                proveedoresPorPais={allProviders}
              />
              <WatchedButton
                mediaId={show.id}
                mediaType="tv"
                title={tituloGuardado}
                posterPath={show.poster_path}
                genreIds={genreIds}
                seasonsCount={show.number_of_seasons}
              />
              <WatchlistButton
                mediaId={show.id}
                mediaType="tv"
                title={tituloGuardado}
                posterPath={show.poster_path}
              />
              <MediaShareButton
                mediaId={show.id}
                mediaType="tv"
                title={show.name}
                year={show.first_air_date?.slice(0, 4)}
                score={show.vote_average}
              />
              <AddToListButton
                mediaId={show.id}
                mediaType="tv"
                title={tituloGuardado}
                posterPath={show.poster_path}
              />
            </div>

            <RatingStars
              mediaId={show.id}
              mediaType="tv"
              title={tituloGuardado}
              posterPath={show.poster_path}
              tituloVisible={idioma === 'pt' ? show.name : undefined}
              ofrecerFrase
            />
          </div>
        </div>

        <CreatorRecommendations items={creatorRecs} mediaType="tv" mediaId={show.id} />
        {/* Dónde verla, arriba: es lo que vino a buscar quien llega desde Google. */}
        <StreamingSection
          results={allProviders}
          mediaType="tv"
          mediaId={show.id}
          estreno={{ tipo: 'tv', primeraEmision: show.first_air_date ?? null }}
          hoyServidor={hoyDeFicha(idioma)}
        />
        <DondeVer
          titulo={show.name ?? show.title}
          tipo="tv"
          results={allProviders}
          estreno={{ tipo: 'tv', primeraEmision: show.first_air_date ?? null }}
          idioma={idioma}
        />
        <DondeVerOtrosPaises
          titulo={show.name ?? show.title}
          results={allProviders}
          estreno={{ tipo: 'tv', primeraEmision: show.first_air_date ?? null }}
          idioma={idioma}
        />
        {/* Lo propio de Glynbox, arriba: reseñas de la comunidad y guías (antes iban al final). */}
        <LoDeGlynbox datos={propio} idioma={idioma} />
        <NoticiasCarrusel noticias={noticias} />
        <SeriesReviewsBlock seriesId={show.id} hasSeasons={(show.seasons?.length ?? 0) > 0}>
          <ReviewsSection
            mediaId={show.id}
            mediaType="tv"
            title={tituloGuardado}
            posterPath={show.poster_path}
            inicial={resenas ? { ...resenas, stats: nota } : undefined}
          />
        </SeriesReviewsBlock>
        {/* Las guías no están en inglés: no van en esa ficha. */}
        {!en && <GuiasRelacionadas tipo="tv" id={show.id} titulo={show.name ?? show.title} idioma={idioma} />}
        {trailerKey && <TrailerSection videoKey={trailerKey} />}
        <CastCarousel cast={cast} />
        <CrewSection crew={creators} title={t.creadores} idioma={idioma} />
        {parsedAwards && <AwardsSection awards={parsedAwards} idioma={idioma} />}
        <RatingsSection
          tmdbScore={show.vote_average}
          tmdbVotes={show.vote_count}
          omdb={omdb}
          imdbId={externalIds?.imdb_id}
          mediaId={show.id}
          mediaType="tv"
        />
        <SimilarTitles items={similar} mediaType="tv" idioma={idioma} />
      </div>
    </div>
  )
}
