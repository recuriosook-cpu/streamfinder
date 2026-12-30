import { getPersonCredits, getPosterUrl } from '@/lib/tmdb'
import FilmographyGrid from '@/components/FilmographyGrid'
import ExpandableBio from '@/components/ExpandableBio'
import DirectorCollaborators from '@/components/DirectorCollaborators'
import { createServerClient } from '@/lib/supabase-server'

/**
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

import { notFound } from 'next/navigation'
import { cantidadCorta } from '@/lib/ficha-idioma'
import { idDeFicha } from '@/lib/ficha-id'
import { conIdioma, idiomaTmdb, tr, localeOg, type Idioma } from '@/lib/idioma'
import { datosDePersona, fechaDePersona } from '@/lib/persona-idioma'
import { nombreGenero } from '@/app/generos/[id]/genre-constants'
import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'
import Image from 'next/image'
import Link from '@/components/Enlace'
import { Calendar, MapPin, Star, Film, Tv2, BarChart2 } from 'lucide-react'
import Breadcrumb from '@/components/Breadcrumb'
import NoticiasCarrusel from '@/components/noticias/NoticiasCarrusel'
import { noticiasDeFicha } from '@/lib/noticias-publicas'
import ActorAwards from '@/components/ActorAwards'
import FollowActorButton from '@/components/FollowActorButton'
import { decimal } from '@/lib/decimal'

interface DirectorCredit {
  id: number; title?: string; name?: string; job: string
  poster_path: string | null; media_type: 'movie' | 'tv'
  release_date?: string; first_air_date?: string
  vote_average: number; vote_count: number; genre_ids?: number[]
}

const GENRE_MAP: Record<number, string> = {
  28: 'Acción', 12: 'Aventura', 16: 'Animación', 35: 'Comedia', 80: 'Crimen',
  99: 'Documental', 18: 'Drama', 10751: 'Familia', 14: 'Fantasía', 36: 'Historia',
  27: 'Terror', 10402: 'Música', 9648: 'Misterio', 10749: 'Romance',
  878: 'Ciencia ficción', 53: 'Thriller', 10752: 'Guerra', 37: 'Western',
}

function personAge(birthday: string | null | undefined, deathday: string | null | undefined): number | null {
  if (!birthday) return null
  const end = deathday ? new Date(deathday) : new Date()
  const birth = new Date(birthday)
  const a = end.getFullYear() - birth.getFullYear()
  const m = end.getMonth() - birth.getMonth()
  return m < 0 || (m === 0 && end.getDate() < birth.getDate()) ? a - 1 : a
}

export async function metadataDirector(rawId: string, idioma: Idioma): Promise<Metadata> {
  const id = String(idDeFicha(rawId, n => conIdioma(idioma, `/director/${n}`)))
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const person: any = await datosDePersona(Number(id), idioma)
  if (!person?.name) notFound()
  {
    const photoUrl = person.profile_path
      ? `https://image.tmdb.org/t/p/w500${person.profile_path}`
      : 'https://www.glynbox.com/logo.png'
    const description = (idioma !== 'es' ? (!person.bioEnIngles && person.biography?.slice(0, 160)) || tr(idioma, '', `Filmografia, prêmios e curiosidades de ${person.name} no Glynbox`, `Filmography, awards, and trivia for ${person.name} on Glynbox`) : null)
      ?? person.biography?.slice(0, 160) ?? `Filmografía del director ${person.name} en Glynbox`
    return {
      // Por ahora sólo datos de TMDB: fuera del índice (Google sigue los links a
      // las fichas). No está en ningún sitemap. Ver lib/ficha-indexable.ts.
      robots: { index: false, follow: true },
      title:       tr(idioma, `${person.name} — Director — Glynbox`, `${person.name} — ${person.gender === 1 ? 'Diretora' : 'Diretor'} — Glynbox`, `${person.name} — Director — Glynbox`),
      description,
      openGraph:   { title: person.name, description, images: [{ url: photoUrl, width: 500, height: 750, alt: person.name }], siteName: 'Glynbox', ...localeOg(idioma) },
      twitter:     { card: 'summary_large_image', title: `${person.name} — Glynbox`, description, images: [photoUrl] },
      alternates:  { canonical: `https://www.glynbox.com${conIdioma(idioma, `/director/${id}`)}` },
      itunes: itunesPara(`/director/${id}`),
    }
  }
}

/** La página de un director o una directora: `/director/[id]` y `/pt/director/[id]` son envoltorios de esto. */
export default async function FichaDirector({ rawId, idioma }: { rawId: string; idioma: Idioma }) {
  const numId = idDeFicha(rawId, n => conIdioma(idioma, `/director/${n}`))
  const t = (es: string, pt: string, en: string) => tr(idioma, es, pt, en)
  /** "1990s" ("Anos 1990" en portugués). */
  const decada = (d: string) => t(d, `Anos ${d.slice(0, -1)}`, d)
  const nota = (n: number) => decimal(n, idioma, 1)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let creditsData: any = { cast: [], crew: [] }

  // 404 sólo si TMDB dice que no existe; si TMDB falla, error (y no un 404 que la CDN guarda un día).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const person: any = await datosDePersona(numId, idioma)
  if (!person?.name) notFound()
  // Las noticias son sólo en castellano.
  const noticiasPedidas = idioma === 'es' ? noticiasDeFicha('person', numId) : []
  const director = t('Director', person.gender === 1 ? 'Diretora' : 'Diretor', 'Director')
  try { creditsData = await getPersonCredits(numId, idiomaTmdb(idioma)) } catch { /* no credits */ }

  // Directed works only (crew where job = Director)
  const allCrew: DirectorCredit[] = (creditsData.crew ?? [])
    .filter((c: DirectorCredit) => c.job === 'Director' && c.poster_path && (c.title || c.name))

  // Deduplicate and sort by date desc
  const seen = new Set<string>()
  const directed: DirectorCredit[] = []
  for (const c of [...allCrew].sort((a, b) => {
    const ya = (a.release_date ?? a.first_air_date ?? '').slice(0, 4) || '0'
    const yb = (b.release_date ?? b.first_air_date ?? '').slice(0, 4) || '0'
    return yb.localeCompare(ya)
  })) {
    const key = `${c.media_type}-${c.id}`
    if (!seen.has(key)) { seen.add(key); directed.push(c) }
  }

  const directedMovies = directed.filter(c => c.media_type === 'movie')
  const directedTV     = directed.filter(c => c.media_type === 'tv')

  // Stats
  const ratedItems = directed.filter(c => c.vote_count >= 50 && c.vote_average > 0)
  const avgRating  = ratedItems.length > 0
    ? ratedItems.reduce((s, c) => s + c.vote_average, 0) / ratedItems.length
    : null

  // Top 4 by rating
  const topRated = [...directed]
    .filter(c => c.vote_count >= 100)
    .sort((a, b) => b.vote_average - a.vote_average)
    .slice(0, 4)

  // Most common genre
  const genreCounts: Record<number, number> = {}
  for (const c of directed) for (const gid of c.genre_ids ?? []) genreCounts[gid] = (genreCounts[gid] ?? 0) + 1
  const topGenreId   = Object.entries(genreCounts).sort((a, b) => Number(b[1]) - Number(a[1]))[0]?.[0]
  const nombreDe = (id: string) => (idioma !== 'es' && nombreGenero(id, idioma)) || GENRE_MAP[Number(id)]
  const topGenreName = topGenreId ? (nombreDe(topGenreId) ?? null) : null

  // Decades worked
  const decades = [...new Set(directed.map(c => {
    const year = Number((c.release_date ?? c.first_air_date ?? '').slice(0, 4))
    return year > 0 ? `${Math.floor(year / 10) * 10}s` : null
  }).filter(Boolean))].sort()

  // Career debut
  const dirYears = directed
    .map(c => parseInt((c.release_date ?? c.first_air_date ?? '').slice(0, 4)))
    .filter(y => y > 1900 && y < 2100)
  const dirFirstYear = dirYears.length > 0 ? Math.min(...dirYears) : null
  const dirCareerStartAge = dirFirstYear && person.birthday
    ? dirFirstYear - new Date(person.birthday).getFullYear()
    : null

  // Decade counts (for bar chart)
  const decadeCountsDir: Record<string, number> = {}
  for (const c of directed) {
    const y = Number((c.release_date ?? c.first_air_date ?? '').slice(0, 4))
    if (y > 1900) {
      const d = `${Math.floor(y / 10) * 10}s`
      decadeCountsDir[d] = (decadeCountsDir[d] ?? 0) + 1
    }
  }
  const decadeMaxDir = Math.max(...Object.values(decadeCountsDir), 1)

  // Top genres (for bar chart, from existing genreCounts)
  const topGenresDir = Object.entries(genreCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, count]) => ({ id: Number(id), name: nombreDe(id) ?? '', count }))
    .filter(g => g.name)
  const genreMaxDir = topGenresDir[0]?.count ?? 1

  // Films for collaborators component (movies + TV, max 20)
  const collaboratorFilms = directed.slice(0, 20).map(c => ({ id: c.id, mediaType: c.media_type }))

  // Glynbox stats (Supabase)
  const supabase = createServerClient()
  const movieIds = directedMovies.slice(0, 50).map(c => c.id)
  const [watchedRes, ratingsRes] = await Promise.all([
    movieIds.length > 0
      ? supabase.from('watched').select('user_id', { count: 'exact', head: false })
          .in('media_id', movieIds).eq('media_type', 'movie')
      : Promise.resolve({ count: 0, data: [] }),
    movieIds.length > 0
      // El promedio por título ya calculado, el mismo de las fichas. Bajar las
      // filas de `ratings` cortaba en 1.000 y contaba los toques del onboarding.
      ? supabase.from('ficha_glynbox').select('notas, promedio').in('media_id', movieIds).eq('media_type', 'movie').gt('notas', 0)
      : Promise.resolve({ data: [] }),
  ])
  const glynboxViewers  = watchedRes.count ?? 0
  const glynboxNotas    = (ratingsRes.data ?? []) as { notas: number; promedio: number | string | null }[]
  const glynboxVotos    = glynboxNotas.reduce((s, r) => s + r.notas, 0)
  const glynboxAvgRaw   = glynboxVotos > 0
    ? glynboxNotas.reduce((s, r) => s + Number(r.promedio ?? 0) * r.notas, 0) / glynboxVotos
    : null

  const personAgeVal = personAge(person.birthday, person.deathday)
  const profileUrl   = person.profile_path ? `https://image.tmdb.org/t/p/h632${person.profile_path}` : null
  const popularityPct = Math.min(Math.round((person.popularity ?? 0) / 150 * 100), 100)

  const noticias = await noticiasPedidas

  return (
    <div className="min-h-screen">
      <div className="max-w-5xl mx-auto px-4 py-6">
        <Breadcrumb items={[{ label: director }, { label: person.name }]} />

        {/* ── Header ───────────────────────────────────────────────── */}
        <div className="flex flex-col md:flex-row gap-8 mb-10">
          {/* Photo */}
          <div className="shrink-0">
            <div className="relative w-44 md:w-52 aspect-[2/3] rounded-xl overflow-hidden bg-[#1C1C27]">
              {profileUrl ? (
                <Image src={profileUrl} alt={person.name} fill className="object-cover object-top" priority />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-16 h-16 text-zinc-600">
                    <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z" />
                  </svg>
                </div>
              )}
            </div>
          </div>

          {/* Info */}
          <div className="flex-1">
            <div className="flex items-center gap-3 flex-wrap mb-2">
              <h1 className="text-3xl font-bold text-white">{person.name}</h1>
              <span className="text-xs font-bold px-2.5 py-1 rounded-full" style={{ backgroundColor: '#FFFD02', color: '#000' }}>{director}</span>
              <FollowActorButton actorId={numId} actorName={person.name} actorPhoto={person.profile_path ?? null} />
            </div>

            <div className="flex flex-col gap-2 text-sm text-[#A0A0B0] mb-5">
              {person.birthday && (
                <span className="flex items-center gap-2">
                  <Calendar size={14} className="shrink-0" />
                  {fechaDePersona(person.birthday, idioma)}
                  {personAgeVal !== null && (
                    <span>({person.deathday ? `† ${personAgeVal} ${t('años', 'anos', 'years old')}` : `${personAgeVal} ${t('años', 'anos', 'years old')}`})</span>
                  )}
                </span>
              )}
              {person.place_of_birth && (
                <span className="flex items-center gap-2">
                  <MapPin size={14} className="shrink-0" />
                  {person.place_of_birth}
                </span>
              )}
            </div>

            {person.biography && (
              <div>
                <h2 className="text-base font-semibold mb-2 text-white">{t('Biografía', 'Biografia', 'Biography')}</h2>
                {person.bioEnIngles && (
                  <p className="mb-1 text-xs text-[#A0A0B0]">Biografia em inglês: o TMDB não tem a tradução.</p>
                )}
                <ExpandableBio bio={person.biography} lang={person.bioEnIngles ? 'en' : undefined} />
              </div>
            )}
          </div>
        </div>

        <NoticiasCarrusel noticias={noticias} />

        {/* ── Top rated ────────────────────────────────────────────── */}
        {topRated.length > 0 && (
          <section className="mb-10">
            <h2 className="text-xl font-bold mb-4">{t('Lo mejor dirigido', 'Melhores trabalhos na direção', 'Best directed')}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {topRated.map(credit => {
                const title = credit.title ?? credit.name ?? ''
                const year  = (credit.release_date ?? credit.first_air_date ?? '').slice(0, 4)
                return (
                  <Link prefetch={false} key={`${credit.media_type}-${credit.id}`} href={`/${credit.media_type}/${credit.id}`} className="group">
                    <div className="relative aspect-[2/3] rounded-lg overflow-hidden bg-[#1C1C27] mb-2">
                      <Image src={getPosterUrl(credit.poster_path, 'w342')} alt={title} fill className="object-cover transition-transform duration-300 group-hover:scale-105" />
                      <div className="absolute bottom-1.5 right-1.5 flex items-center gap-0.5 bg-[#13131A]/90 rounded px-1.5 py-0.5">
                        <Star size={10} className="text-yellow-400 shrink-0" fill="currentColor" />
                        <span className="text-[11px] font-semibold text-white">{nota(credit.vote_average)}</span>
                      </div>
                    </div>
                    <p className="text-xs font-semibold text-white leading-tight line-clamp-2 group-hover:text-zinc-300 transition-colors">{title}</p>
                    {year && <p className="text-[11px] text-[#A0A0B0] mt-0.5">{year}</p>}
                  </Link>
                )
              })}
            </div>
          </section>
        )}

        {/* ── Estadísticas ─────────────────────────────────────────── */}
        <section className="mb-10">
          <h2 className="text-xl font-bold mb-4">{t('Estadísticas del director', `Estatísticas ${person.gender === 1 ? 'da diretora' : 'do diretor'}`, 'Director stats')}</h2>

          {/* Stat cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4 text-center">
              <Film size={18} className="mx-auto mb-2 text-[#FFFD02]" />
              <p className="text-2xl font-bold text-white">{directedMovies.length}</p>
              <p className="text-xs text-[#A0A0B0] mt-0.5">{t('Películas', 'Filmes', 'Movies')}</p>
            </div>
            <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4 text-center">
              <Tv2 size={18} className="mx-auto mb-2 text-[#FFFD02]" />
              <p className="text-2xl font-bold text-white">{directedTV.length}</p>
              <p className="text-xs text-[#A0A0B0] mt-0.5">{t('Series', 'Séries', 'Shows')}</p>
            </div>
            <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4 text-center">
              <Star size={18} className="mx-auto mb-2 text-yellow-400" fill="currentColor" />
              <p className="text-2xl font-bold text-white">{avgRating != null ? nota(avgRating) : '—'}</p>
              <p className="text-xs text-[#A0A0B0] mt-0.5">{t('Nota media TMDB', 'Nota média no TMDB', 'Average TMDB score')}</p>
            </div>
            <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4 text-center">
              <BarChart2 size={18} className="mx-auto mb-2 text-[#FFFD02]" />
              {dirCareerStartAge !== null && dirCareerStartAge >= 0 ? (
                <>
                  <p className="text-2xl font-bold text-white">{dirCareerStartAge}{t(' años', ' anos', ' years old')}</p>
                  <p className="text-xs text-[#A0A0B0] mt-0.5">{t('Al debutar', 'Na estreia', 'Age at debut')}{dirFirstYear ? ` (${dirFirstYear})` : ''}</p>
                </>
              ) : (
                <>
                  <p className="text-lg font-bold text-white">{topGenreName ?? '—'}</p>
                  <p className="text-xs text-[#A0A0B0] mt-0.5">{t('Género más frecuente', 'Gênero mais frequente', 'Most common genre')}</p>
                </>
              )}
            </div>
          </div>

          {/* Visual bar charts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {topGenresDir.length > 0 && (
              <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-5">
                <p className="text-xs font-semibold text-[#A0A0B0] uppercase tracking-wider mb-4">
                  {t('Géneros más frecuentes', 'Gêneros mais frequentes', 'Most common genres')}
                </p>
                <div className="space-y-3">
                  {topGenresDir.map(g => (
                    <div key={g.id}>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs text-zinc-300">{g.name}</span>
                        <span className="text-xs text-[#A0A0B0] tabular-nums">{g.count}</span>
                      </div>
                      <div className="h-1.5 bg-[#1C1C27] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#FFFD02]"
                          style={{ width: `${Math.round((g.count / genreMaxDir) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {Object.keys(decadeCountsDir).length > 0 && (
              <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-5">
                <p className="text-xs font-semibold text-[#A0A0B0] uppercase tracking-wider mb-4">
                  {t('Películas por década', 'Títulos por década', 'Movies by decade')}
                </p>
                <div className="space-y-3">
                  {Object.entries(decadeCountsDir)
                    .sort((a, b) => a[0].localeCompare(b[0]))
                    .map(([decade, count]) => (
                      <div key={decade}>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs text-zinc-300">{decada(decade)}</span>
                          <span className="text-xs text-[#A0A0B0] tabular-nums">{count}</span>
                        </div>
                        <div className="h-1.5 bg-[#1C1C27] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#FFFD02]"
                            style={{ width: `${Math.round((count / decadeMaxDir) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ── Actores frecuentes (lazy client) ─────────────────────────────── */}
        {collaboratorFilms.length > 0 && (
          <DirectorCollaborators films={collaboratorFilms} />
        )}

        {/* ── En Glynbox ───────────────────────────────────────────── */}
        {(glynboxViewers > 0 || glynboxAvgRaw != null) && (
          <section className="mb-10">
            <h2 className="text-xl font-bold mb-4">{t('En Glynbox', 'No Glynbox', 'On Glynbox')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {glynboxViewers > 0 && (
                <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4 flex items-center gap-4">
                  <div className="text-3xl">👁</div>
                  <div>
                    <p className="text-2xl font-bold text-white">{cantidadCorta(glynboxViewers, idioma)}</p>
                    <p className="text-xs text-[#A0A0B0]">{t('usuarios vieron sus películas', glynboxViewers === 1 ? 'usuário viu seus filmes' : 'usuários viram seus filmes', 'users have watched their movies')}</p>
                  </div>
                </div>
              )}
              {glynboxAvgRaw != null && (
                <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4 flex items-center gap-4">
                  <div className="text-3xl">⭐</div>
                  <div>
                    <div className="flex items-baseline gap-2">
                      <p className="text-2xl font-bold text-white">{nota(glynboxAvgRaw)}<span className="text-sm text-[#A0A0B0]">/5</span></p>
                      {avgRating != null && (
                        <p className="text-xs text-[#A0A0B0]">vs {nota(avgRating / 2)} TMDB</p>
                      )}
                    </div>
                    <p className="text-xs text-[#A0A0B0]">{t('calificación media en Glynbox (', 'nota média no Glynbox (', 'average rating on Glynbox (')}{glynboxVotos}{t(' votos)', glynboxVotos === 1 ? ' voto)' : ' votos)', ' ratings)')}</p>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ── Premios ───────────────────────────────────────────────── */}
        <ActorAwards tmdbId={numId} />

        {/* ── Popularidad ───────────────────────────────────────────── */}
        <section className="mb-10">
          <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4 flex flex-col gap-2">
            <p className="text-xs font-semibold text-[#A0A0B0] uppercase tracking-wider">{t('Popularidad TMDB', 'Popularidade no TMDB', 'TMDB popularity')}</p>
            <div className="flex items-center gap-3">
              <div className="flex-1 h-2.5 bg-[#1C1C27] rounded-full overflow-hidden">
                <div className="h-full rounded-full bg-[#FFFD02]" style={{ width: `${popularityPct}%` }} />
              </div>
              <span className="text-sm font-bold text-white tabular-nums">{nota(person.popularity ?? 0)}</span>
            </div>
          </div>
        </section>

        {/* ── Filmografía completa ──────────────────────────────────── */}
        {directed.length > 0 && (
          <FilmographyGrid credits={directed} title={t('Filmografía como director', `Filmografia como ${director.toLowerCase()}`, 'Filmography as director')} />
        )}
      </div>
    </div>
  )
}
