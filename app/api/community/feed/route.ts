import { NextRequest, NextResponse, after } from 'next/server'
import { fetchTmdb } from '@/lib/tmdb-castellano'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  CORS_HEADERS,
  corsPreflight,
  getFollowingIds,
  getProfilesById,
  getSupabase,
  getSupabaseAsUser,
  jsonError,
  privateCache,
  readPaging,
  requireUserId,
  type CommunityProfile,
} from '@/lib/community-api'
import { enforceRateLimit } from '@/lib/rate-limit'
import { detectarPaisEnSegundoPlano } from '@/lib/pais-perfil'
import { idiomaTmdb, normalizarIdioma, pideTitulosDeEspana, tr, type Idioma } from '@/lib/idioma'
import { nivelEn } from '@/lib/notification-content'
import {
  POCOS_SEGUIDOS,
  cuentasDestacadas,
  cumpleanosDeFamosos,
  estrenosDeFamosos,
  ordenarFeed,
  recomendacionesFerlage,
  type FamosoCumpleItem,
  type FamosoEstrenoItem,
  type FerlageItem,
} from '@/lib/feed-extras'

/**
 * Feed de comunidad para la app nativa.
 *
 * Junta lo que hicieron los usuarios que seguís en un solo stream ordenado por
 * fecha, igual que `app/comunidad/page.tsx` de la web, pero armado del lado del
 * servidor: la web dispara 6 consultas en paralelo desde el navegador y acá eso
 * sería 6 round-trips desde el teléfono.
 *
 * Lee con el token del usuario, no como anónimo: la RLS decide qué ve cada uno
 * ("Ocultar actividad", con `puede_ver_actividad` en las políticas de vistas,
 * notas y watchlist). Que las lecturas vayan como quien mira es lo que hay que
 * hacer igual: si mañana una regla depende de quién mira, ya está.
 *
 * Los `level_up` siguen viniendo vacíos: `notifications` sólo la lee su dueño,
 * y esto pide las de otros.
 *
 * ── `v=2` (la app 1.0.16) ──────────────────────────────────────────────────
 *
 * La app que manda `v=2` sabe dibujar tarjetas nuevas, y sólo a ella se le
 * mandan (la 1.0.15 dibujaría cualquier tipo desconocido como una vista, mal):
 *
 *   · `ferlage`: las recomendaciones de Ferlage.
 *   · `famoso_cumple` y `famoso_estreno`: de los famosos que seguís.
 *   · Si seguís a poca gente (menos de 5, o menos de 10 cosas en 2 semanas),
 *     actividad de cuentas verificadas y populares, con `sugerido: true`.
 *     Si no seguís a nadie, el feed ya no queda vacío.
 *
 * Para todos: entran todas las calificaciones (antes, sólo de 3,5 para
 * arriba), y el orden pone primero lo de quien seguís y no deja que una misma
 * persona ocupe más de 2 lugares seguidos (`ordenarFeed`).
 */

export const OPTIONS = corsPreflight

const TMDB_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY

/** Cuántos ítems devuelve una página por defecto. */
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 50

/**
 * Votos mínimos en TMDB para que una película entre como recomendación.
 *
 * 500, exactamente el mismo valor que usa `loadRecommendations` en
 * `app/comunidad/page.tsx`. Con `sort_by=vote_average.desc` el filtro no es un
 * detalle: sin él, el top serían títulos con 3 votos y un 10 de promedio.
 *
 * Es el único `vote_count` que toca el feed. Las tablas de Supabase que arman
 * el resto del stream (reviews, watchlist, lists) no tienen esa columna.
 */
const RECOMMENDATION_MIN_VOTES = 500

/** Cuántas recomendaciones se traen por carga. Igual que la web. */
const RECOMMENDATION_COUNT = 8

/**
 * Cada cuántos ítems del feed se intercala una recomendación.
 *
 * La web las inyecta cada 4 después de mezclar. Se replica acá para que el
 * ritmo del feed sea el mismo en los dos lados.
 */
const RECOMMENDATION_EVERY = 4

/** Nombre de género (como lo guarda `profiles.favorite_genres`) → id de TMDB. */
const GENRE_TO_ID: Record<string, number> = {
  'Acción': 28, 'Comedia': 35, 'Drama': 18, 'Terror': 27,
  'Ciencia ficción': 878, 'Thriller': 53, 'Animación': 16,
  'Romance': 10749, 'Documental': 99, 'Aventura': 12,
  'Fantasía': 14, 'Misterio': 9648, 'Historia': 36,
  'Crimen': 80, 'Musical': 10402, 'Western': 37, 'Guerra': 10752,
  'Familia': 10751,
}

/**
 * Techo por fuente antes de mezclar.
 *
 * El feed no tiene cursor: se traen las ventanas más recientes de cada tabla,
 * se mezclan y se corta la página pedida. Es lo que hace la web y alcanza
 * porque nadie pagina 200 ítems hacia atrás en un feed social; pasada esa
 * profundidad, la respuesta se queda sin ítems y la app deja de pedir.
 */
const SOURCE_LIMIT = 60

/** Un minuto, como pide el brief. Privada: el feed depende de a quién seguís. */
const CACHE_SECONDS = 60

type FeedMode = 'all' | 'reviews' | 'lists' | 'activity'

const MODES: FeedMode[] = ['all', 'reviews', 'lists', 'activity']

/** Los tipos que tienen autor y fecha, o sea los que ordenan el stream. */
export type AuthoredItemType =
  | 'review'
  | 'rating'
  | 'watchlist'
  | 'watched'
  | 'follow'
  | 'list_created'
  | 'level_up'

export type FeedItemType = AuthoredItemType | 'recommendation'

interface BaseItem {
  /** Clave estable para el `keyExtractor` de la lista. */
  key: string
  type: AuthoredItemType
  userId: string
  /** ISO por el que se ordena todo el stream. */
  sortTime: string
  /** De una cuenta que no sigue, para completar (sólo con `v=2`). */
  sugerido?: boolean
}

export interface ReviewItem extends BaseItem {
  type: 'review'
  reviewId: string
  mediaId: number
  mediaType: 'movie' | 'tv'
  mediaTitle: string
  mediaPosterPath: string | null
  rating: number | null
  body: string | null
  hasSpoiler: boolean
  likeCount: number
  likedByMe: boolean
}

export interface RatingItem extends BaseItem {
  type: 'rating'
  mediaId: number
  mediaType: 'movie' | 'tv'
  mediaTitle: string
  mediaPosterPath: string | null
  rating: number
}

export interface WatchlistItem extends BaseItem {
  type: 'watchlist'
  mediaId: number
  mediaType: 'movie' | 'tv'
  mediaTitle: string
  mediaPosterPath: string | null
}

export interface WatchedItem extends BaseItem {
  type: 'watched'
  mediaId: number
  mediaType: 'movie' | 'tv'
  mediaTitle: string
  mediaPosterPath: string | null
}

export interface FollowItem extends BaseItem {
  type: 'follow'
  /** A quién empezó a seguir. Su perfil también viaja en `profiles`. */
  targetUserId: string
}

export interface ListItem extends BaseItem {
  type: 'list_created'
  listId: string
  listTitle: string
  listDescription: string | null
  previews: (string | null)[]
  itemCount: number
}

export interface LevelUpItem extends BaseItem {
  type: 'level_up'
  levelName: string
}

/**
 * Sugerencia de TMDB intercalada en el feed.
 *
 * No tiene autor ni fecha, así que no hereda `BaseItem`: no participa del orden
 * cronológico, se inserta después de ordenar.
 */
export interface RecommendationItem {
  key: string
  type: 'recommendation'
  movieId: number
  title: string
  year: string
  posterPath: string | null
  backdropPath: string | null
}

export type AuthoredItem =
  | ReviewItem
  | RatingItem
  | WatchlistItem
  | WatchedItem
  | FollowItem
  | ListItem
  | LevelUpItem

export type { FerlageItem, FamosoCumpleItem, FamosoEstrenoItem }

/** Las tarjetas que sólo recibe la app con `v=2`. */
export type ExtraItem = FerlageItem | FamosoCumpleItem | FamosoEstrenoItem

export type FeedItem = AuthoredItem | RecommendationItem | ExtraItem

export interface CommunityFeedResponse {
  items: FeedItem[]
  /** Autores de los ítems, para no repetir el perfil en cada uno. */
  profiles: CommunityProfile[]
  page: number
  limit: number
  /** Hay al menos una página más. */
  hasMore: boolean
  /** `true` cuando el usuario no sigue a nadie: la app muestra el CTA. */
  followsNobody: boolean
}

/** Qué fuentes entra a pedir cada modo. */
function sourcesFor(mode: FeedMode) {
  const activity = mode === 'all' || mode === 'activity'
  return {
    reviews: mode === 'all' || mode === 'reviews',
    ratings: activity,
    watchlist: activity,
    watched: activity,
    follows: activity,
    lists: mode === 'all' || mode === 'lists',
    levelUps: activity,
  }
}

async function loadReviews(
  supabase: SupabaseClient,
  followIds: string[],
  userId: string
): Promise<ReviewItem[]> {
  const { data, error } = await supabase
    .from('reviews')
    .select(
      'id, user_id, media_id, media_type, title, poster_path, rating, body, has_spoiler, created_at, review_likes(user_id)'
    )
    .in('user_id', followIds)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)

  if (error) return []

  type Row = {
    id: string
    user_id: string
    media_id: number
    media_type: 'movie' | 'tv'
    title: string
    poster_path: string | null
    rating: number | null
    body: string | null
    has_spoiler: boolean | null
    created_at: string
    review_likes: { user_id: string }[] | null
  }

  return ((data ?? []) as Row[]).map((row) => ({
    key: `review-${row.id}`,
    type: 'review' as const,
    userId: row.user_id,
    sortTime: row.created_at,
    reviewId: row.id,
    mediaId: row.media_id,
    mediaType: row.media_type,
    mediaTitle: row.title,
    mediaPosterPath: row.poster_path,
    rating: row.rating,
    body: row.body,
    hasSpoiler: row.has_spoiler ?? false,
    likeCount: row.review_likes?.length ?? 0,
    likedByMe: (row.review_likes ?? []).some((like) => like.user_id === userId),
  }))
}

async function loadRatings(
  supabase: SupabaseClient,
  followIds: string[]
): Promise<RatingItem[]> {
  const { data, error } = await supabase
    .from('ratings')
    .select('id, user_id, media_id, media_type, title, poster_path, rating, rated_at')
    // Todas, desde 2026-10 (antes, sólo de 3,5 para arriba): lo que no le
    // gustó a un amigo también dice algo.
    .in('user_id', followIds)
    .order('rated_at', { ascending: false })
    .limit(SOURCE_LIMIT)

  if (error) return []

  type Row = {
    id: string
    user_id: string
    media_id: number
    media_type: 'movie' | 'tv'
    title: string
    poster_path: string | null
    rating: number
    rated_at: string
  }

  return ((data ?? []) as Row[]).map((row) => ({
    key: `rating-${row.id}`,
    type: 'rating' as const,
    userId: row.user_id,
    sortTime: row.rated_at,
    mediaId: row.media_id,
    mediaType: row.media_type,
    mediaTitle: row.title,
    mediaPosterPath: row.poster_path,
    rating: row.rating,
  }))
}

async function loadWatchlist(
  supabase: SupabaseClient,
  followIds: string[]
): Promise<WatchlistItem[]> {
  const { data, error } = await supabase
    .from('watchlist')
    .select('id, user_id, media_id, media_type, title, poster_path, added_at')
    .in('user_id', followIds)
    .order('added_at', { ascending: false })
    .limit(SOURCE_LIMIT)

  if (error) return []

  type Row = {
    id: string
    user_id: string
    media_id: number
    media_type: 'movie' | 'tv'
    title: string
    poster_path: string | null
    added_at: string
  }

  return ((data ?? []) as Row[]).map((row) => ({
    key: `watchlist-${row.id}`,
    type: 'watchlist' as const,
    userId: row.user_id,
    sortTime: row.added_at,
    mediaId: row.media_id,
    mediaType: row.media_type,
    mediaTitle: row.title,
    mediaPosterPath: row.poster_path,
  }))
}

async function loadWatched(
  supabase: SupabaseClient,
  followIds: string[]
): Promise<WatchedItem[]> {
  const { data, error } = await supabase
    .from('watched')
    .select('id, user_id, media_id, media_type, title, poster_path, watched_at')
    .in('user_id', followIds)
    .order('watched_at', { ascending: false })
    .limit(SOURCE_LIMIT)

  if (error) return []

  type Row = {
    id: string
    user_id: string
    media_id: number
    media_type: 'movie' | 'tv'
    title: string
    poster_path: string | null
    watched_at: string | null
  }

  return ((data ?? []) as Row[])
    // `watched_at` tiene DEFAULT NOW() pero es nullable: una fila sin fecha no
    // puede ordenarse y rompería el merge.
    .filter((row) => row.watched_at !== null)
    .map((row) => ({
      key: `watched-${row.id}`,
      type: 'watched' as const,
      userId: row.user_id,
      sortTime: row.watched_at as string,
      mediaId: row.media_id,
      mediaType: row.media_type,
      mediaTitle: row.title,
      mediaPosterPath: row.poster_path,
    }))
}

/**
 * "Fulano empezó a seguir a Mengano".
 *
 * Sale de `follows`, que es de lectura pública. El perfil del seguido se
 * resuelve después junto con el resto: por eso el item guarda `targetUserId` y
 * no el perfil entero.
 */
async function loadFollows(
  supabase: SupabaseClient,
  followIds: string[],
  userId: string
): Promise<FollowItem[]> {
  const { data, error } = await supabase
    .from('follows')
    .select('follower_id, following_id, created_at')
    .in('follower_id', followIds)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)

  if (error) return []

  type Row = {
    follower_id: string
    following_id: string
    created_at: string
  }

  return ((data ?? []) as Row[])
    // "Te siguió a vos" no va como novedad ajena: eso ya llega por
    // notificaciones y en el feed se leería raro en tercera persona.
    .filter((row) => row.following_id !== userId)
    .map((row) => ({
      key: `follow-${row.follower_id}-${row.following_id}`,
      type: 'follow' as const,
      userId: row.follower_id,
      sortTime: row.created_at,
      targetUserId: row.following_id,
    }))
}

async function loadLists(
  supabase: SupabaseClient,
  followIds: string[]
): Promise<ListItem[]> {
  const { data, error } = await supabase
    .from('lists')
    .select('id, user_id, title, description, created_at')
    .in('user_id', followIds)
    .eq('is_public', true)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)

  if (error) return []

  type Row = {
    id: string
    user_id: string
    title: string
    description: string | null
    created_at: string
  }

  const rows = (data ?? []) as Row[]
  if (rows.length === 0) return []

  // Portadas y conteos en una sola consulta para todas las listas de la página.
  const { data: itemsData } = await supabase
    .from('list_items')
    .select('list_id, poster_path')
    .in(
      'list_id',
      rows.map((row) => row.id)
    )
    .order('list_id', { ascending: true })
    .order('position', { ascending: true })
    .limit(1000)

  const previews = new Map<string, (string | null)[]>()
  const counts = new Map<string, number>()

  for (const item of (itemsData ?? []) as {
    list_id: string
    poster_path: string | null
  }[]) {
    counts.set(item.list_id, (counts.get(item.list_id) ?? 0) + 1)
    const bucket = previews.get(item.list_id) ?? []
    if (bucket.length < 4) {
      bucket.push(item.poster_path)
      previews.set(item.list_id, bucket)
    }
  }

  return rows.map((row) => ({
    key: `list-${row.id}`,
    type: 'list_created' as const,
    userId: row.user_id,
    sortTime: row.created_at,
    listId: row.id,
    listTitle: row.title,
    listDescription: row.description,
    previews: previews.get(row.id) ?? [],
    itemCount: counts.get(row.id) ?? 0,
  }))
}

async function loadLevelUps(
  supabase: SupabaseClient,
  followIds: string[],
  idioma: Idioma
): Promise<LevelUpItem[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('id, user_id, review_title, created_at')
    .in('user_id', followIds)
    .eq('type', 'level_up')
    .order('created_at', { ascending: false })
    .limit(20)

  if (error) return []

  type Row = {
    id: string
    user_id: string
    review_title: string | null
    created_at: string
  }

  return ((data ?? []) as Row[]).map((row) => ({
    key: `levelup-${row.id}`,
    type: 'level_up' as const,
    userId: row.user_id,
    sortTime: row.created_at,
    // La web guarda el nombre del nivel en `review_title`, que es la columna
    // genérica de texto de `notifications`.
    levelName: nivelEn(row.review_title ?? tr(idioma, 'un nuevo nivel', 'um novo nível', 'a new level'), idioma),
  }))
}

/**
 * Recomendaciones de TMDB según los géneros favoritos del usuario.
 *
 * Calcado de `loadRecommendations` de la web: mismos parámetros, mismo tope de
 * 3 géneros y mismo `vote_count.gte`. Devuelve vacío ante cualquier fallo — es
 * relleno del feed, no puede voltear la respuesta.
 */
async function loadRecommendations(
  supabase: SupabaseClient,
  userId: string,
  idioma: Idioma,
  espana: boolean
): Promise<RecommendationItem[]> {
  if (!TMDB_KEY) return []

  const { data } = await supabase
    .from('profiles')
    .select('favorite_genres')
    .eq('id', userId)
    .maybeSingle()

  const favorites =
    (data as { favorite_genres: string[] | null } | null)?.favorite_genres ?? []

  const genreIds = favorites
    .map((name) => GENRE_TO_ID[name])
    .filter(Boolean)
    .slice(0, 3)

  const genreParam =
    genreIds.length > 0 ? `&with_genres=${genreIds.join(',')}` : ''

  try {
    const res = await fetchTmdb(
      `https://api.themoviedb.org/3/discover/movie?api_key=${TMDB_KEY}` +
        `&language=${idiomaTmdb(idioma, espana)}&sort_by=vote_average.desc` +
        `&vote_count.gte=${RECOMMENDATION_MIN_VOTES}&page=1${genreParam}`,
      { next: { revalidate: 3600 } }
    )
    if (!res.ok) return []

    const body = (await res.json()) as {
      results?: {
        id: number
        title: string
        release_date?: string
        poster_path: string | null
        backdrop_path: string | null
      }[]
    }

    return (body.results ?? []).slice(0, RECOMMENDATION_COUNT).map((movie) => ({
      key: `rec-${movie.id}`,
      type: 'recommendation' as const,
      movieId: movie.id,
      title: movie.title,
      year: (movie.release_date ?? '').slice(0, 4),
      posterPath: movie.poster_path,
      backdropPath: movie.backdrop_path,
    }))
  } catch {
    return []
  }
}

/**
 * Intercala una recomendación cada `RECOMMENDATION_EVERY` ítems.
 *
 * Va después de cortar la página y no antes de ordenar: las recomendaciones no
 * tienen fecha, así que no pueden participar del orden cronológico sin
 * inventarles una.
 */
function interleave(
  items: (AuthoredItem | ExtraItem)[],
  recommendations: RecommendationItem[]
): FeedItem[] {
  if (recommendations.length === 0) return items

  const result: FeedItem[] = []
  let next = 0

  items.forEach((item, index) => {
    result.push(item)
    if ((index + 1) % RECOMMENDATION_EVERY === 0 && next < recommendations.length) {
      result.push(recommendations[next++])
    }
  })

  // Página muy corta como para que caiga una por la regla de cada 4: se agrega
  // una igual, si no la sección quedaría sin ninguna.
  if (items.length > 0 && items.length < RECOMMENDATION_EVERY && next === 0) {
    result.push(recommendations[0])
  }

  return result
}

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, CORS_HEADERS)
  if (limited) return limited

  const supabase = getSupabase()
  if (!supabase) return jsonError('Server misconfigured', 500)

  const userId = await requireUserId(req, supabase)
  if (!userId) return jsonError('Unauthorized', 401)

  // La app no pasa por /api/perfil/pais: el país del perfil se detecta acá,
  // después de contestar. Ver lib/pais-perfil.ts.
  after(() => detectarPaisEnSegundoPlano(userId, req.headers))

  // Las lecturas del feed van con los permisos de quien pregunta, no como
  // visitante: la RLS (`puede_ver_actividad`) decide con esos permisos.
  // `requireUserId` ya validó el token.
  const token = req.headers.get('authorization')!.slice('Bearer '.length)
  const db = getSupabaseAsUser(token) ?? supabase

  const rawMode = req.nextUrl.searchParams.get('mode') ?? 'all'
  // La app manda `lang=en` (1.0.16) o `lang=pt` (1.0.29): los títulos recomendados de TMDB.
  const idioma = normalizarIdioma(req.nextUrl.searchParams.get('lang'))
  const espana = pideTitulosDeEspana(req.nextUrl.searchParams)
  const mode: FeedMode = (MODES as string[]).includes(rawMode)
    ? (rawMode as FeedMode)
    : 'all'

  const { page, limit } = readPaging(req, DEFAULT_LIMIT, MAX_LIMIT)

  // La app 1.0.16 manda `v=2`: entiende las tarjetas nuevas y el relleno.
  const v2 = req.nextUrl.searchParams.get('v') === '2'

  const followIds = await getFollowingIds(db, userId)

  if (followIds.length === 0 && !v2) {
    const empty: CommunityFeedResponse = {
      items: [],
      profiles: [],
      page,
      limit,
      hasMore: false,
      followsNobody: true,
    }
    return NextResponse.json(empty, {
      headers: { ...CORS_HEADERS, ...privateCache(CACHE_SECONDS) },
    })
  }

  const want = sourcesFor(mode)

  /** Todo lo de un grupo de cuentas. `sugerido` marca a las que no sigue. */
  const yo: string = userId
  async function actividadDe(ids: string[], sugerido: boolean): Promise<AuthoredItem[]> {
    if (ids.length === 0) return []
    const partes = await Promise.all([
      want.reviews ? loadReviews(db, ids, yo) : [],
      want.ratings ? loadRatings(db, ids) : [],
      want.watchlist ? loadWatchlist(db, ids) : [],
      want.watched ? loadWatched(db, ids) : [],
      // Los follows y los niveles de cuentas que no sigue no le dicen nada.
      want.follows && !sugerido ? loadFollows(db, ids, yo) : [],
      want.lists ? loadLists(db, ids) : [],
      want.levelUps && !sugerido ? loadLevelUps(db, ids, idioma) : [],
    ])
    const todos: AuthoredItem[] = partes.flat()
    return sugerido ? todos.map(i => ({ ...i, sugerido: true })) : todos
  }

  const propios = await actividadDe(followIds, false)

  // Poca gente, o poca actividad en 2 semanas: se completa con cuentas
  // verificadas y populares.
  const hace14 = new Date(Date.now() - 14 * 86_400_000).toISOString()
  const recientes = propios.filter(i => i.sortTime >= hace14).length
  const completar = v2 && (followIds.length < POCOS_SEGUIDOS || recientes < 10)
  const [sugeridos, extras] = await Promise.all([
    completar ? cuentasDestacadas(db, userId, followIds).then(ids => actividadDe(ids, true)) : [],
    v2 && mode === 'all'
      ? Promise.all([
          recomendacionesFerlage(db, idioma, espana),
          cumpleanosDeFamosos(db, userId),
          estrenosDeFamosos(db, userId, idioma),
        ]).then(p => p.flat())
      : ([] as ExtraItem[]),
  ])

  const merged: (AuthoredItem | ExtraItem)[] = ordenarFeed<AuthoredItem | ExtraItem>([
    ...propios,
    ...sugeridos,
    ...extras,
  ])

  const from = page * limit
  const pageItems = merged.slice(from, from + limit)

  // Los perfiles se piden sólo para los ítems de esta página; las
  // recomendaciones y los famosos no tienen autor. Los items de follow aportan
  // dos ids: quien sigue y a quién.
  const profileIds = pageItems.flatMap((item) =>
    item.type === 'follow'
      ? [item.userId, item.targetUserId]
      : 'userId' in item ? [item.userId] : []
  )

  const [profiles, recommendations] = await Promise.all([
    getProfilesById(db, profileIds),
    // Sólo en el modo completo: filtrando por "reseñas" o por "listas", meter
    // sugerencias de TMDB rompería el filtro que el usuario acaba de elegir.
    mode === 'all' ? loadRecommendations(db, userId, idioma, espana) : [],
  ])

  const body: CommunityFeedResponse = {
    items: interleave(pageItems, recommendations),
    profiles: [...profiles.values()],
    page,
    limit,
    hasMore: from + limit < merged.length,
    followsNobody: followIds.length === 0,
  }

  return NextResponse.json(body, {
    headers: { ...CORS_HEADERS, ...privateCache(CACHE_SECONDS) },
  })
}
