import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  CORS_HEADERS,
  corsPreflight,
  getFollowingIds,
  getSupabase,
  getSupabaseAsUser,
  jsonError,
  privateCache,
  readBearer,
  readPaging,
  requireUserId,
  type ProfileRow,
} from '@/lib/community-api'
import { enforceRateLimit } from '@/lib/rate-limit'
import { requireAdminClient } from '@/lib/service-role'

/**
 * Usuarios sugeridos para seguir.
 *
 * Esto la web no lo tiene: en `app/comunidad` el botón "Descubrir usuarios"
 * sólo cambia a la pestaña de compatibilidad, que puntúa gente que YA seguís.
 *
 * Los tres criterios salen de las tablas de actividad y no de columnas de
 * `profiles`, porque ahí no hay con qué rankear (verificado contra la base):
 *
 *   - `profiles.created_at` NO EXISTE, así que no se puede saber quién se
 *     registró hace poco. "Recientes" es entonces "vio algo hace poco", que
 *     además es mejor señal para decidir a quién seguir.
 *   - `profiles.verified` existe desde el 2026-10-21, pero son un par de
 *     cuentas: alcanza para el tilde, no para rankear.
 *   - `profiles.level` está en 1 para 112 de 113 perfiles y `points` en 0 para
 *     112 de 113 (el RPC `add_points` todavía no está instalado), así que
 *     ordenar por nivel o por puntos devuelve una lista de una persona.
 *
 * Los tres criterios excluyen siempre al propio usuario y a quienes ya sigue:
 * sugerir a alguien que ya está en tu lista es la forma más rápida de que la
 * pestaña se sienta rota.
 */

export const OPTIONS = corsPreflight

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 50

/** Cinco minutos, como pide el brief. Privada: excluye a quienes ya seguís. */
const CACHE_SECONDS = 300

type DiscoverTab = 'recent' | 'top' | 'cinefilos' | 'suggestions'

const TABS: DiscoverTab[] = ['recent', 'top', 'cinefilos', 'suggestions']

export interface DiscoverUser {
  id: string
  username: string | null
  displayName: string | null
  avatarUrl: string | null
  bio: string | null
  level: number
  points: number
  watchedCount: number
  reviewCount: number
  listCount: number
  followerCount: number
}

export interface CommunityDiscoverResponse {
  tab: DiscoverTab
  users: DiscoverUser[]
  page: number
  limit: number
  hasMore: boolean
}

/**
 * Ids que el usuario no debería ver sugeridos por un bloqueo.
 *
 * Se lee con el cliente del usuario y no con el anónimo: `blocked_users` tiene
 * policy de dueño, así que con la anon key devuelve cero filas y el filtro
 * quedaría de adorno.
 *
 * Se preguntan las dos direcciones. La de "yo lo bloqueé" seguro es legible; la
 * de "me bloqueó" depende de que exista una policy para el bloqueado, y si no
 * la hay vuelve vacía y se filtra sólo en un sentido. Degrada bien: en el peor
 * caso se sugiere a alguien que te bloqueó, no al revés.
 */
async function getBlockedIds(
  userClient: SupabaseClient,
  userId: string
): Promise<Set<string>> {
  const blocked = new Set<string>()

  const [iBlocked, blockedMe] = await Promise.all([
    userClient.from('blocked_users').select('blocked_id').eq('blocker_id', userId),
    userClient.from('blocked_users').select('blocker_id').eq('blocked_id', userId),
  ])

  for (const row of (iBlocked.data ?? []) as { blocked_id: string }[]) {
    blocked.add(row.blocked_id)
  }
  for (const row of (blockedMe.data ?? []) as { blocker_id: string }[]) {
    blocked.add(row.blocker_id)
  }

  return blocked
}

/**
 * Sugerencias de segundo grado: a quién sigue la gente que seguís.
 *
 * El puntaje es cuántos de tus seguidos siguen a cada candidato. No hace falta
 * nada más elaborado: con `follows` en 73 filas, "lo siguen 3 de los tuyos"
 * ordena mejor que cualquier heurística inventada.
 *
 * Devuelve `[]` cuando no seguís a nadie —no hay segundo grado que calcular— y
 * el cliente cae a otra pestaña.
 */
async function rankBySecondDegree(
  supabase: SupabaseClient,
  followIds: string[],
  excluded: Set<string>
): Promise<string[]> {
  if (followIds.length === 0) return []

  const { data, error } = await supabase
    .from('follows')
    .select('following_id')
    .in('follower_id', followIds)

  if (error) return []

  const tally = new Map<string, number>()
  for (const row of (data ?? []) as { following_id: string }[]) {
    if (excluded.has(row.following_id)) continue
    tally.set(row.following_id, (tally.get(row.following_id) ?? 0) + 1)
  }

  return [...tally.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => id)
}

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, CORS_HEADERS)
  if (limited) return limited

  const supabase = getSupabase()
  if (!supabase) return jsonError('Server misconfigured', 500)

  const userId = await requireUserId(req, supabase)
  if (!userId) return jsonError('Unauthorized', 401)

  const rawTab = req.nextUrl.searchParams.get('tab') ?? 'recent'
  const tab: DiscoverTab = (TABS as string[]).includes(rawTab)
    ? (rawTab as DiscoverTab)
    : 'recent'

  const { page, limit } = readPaging(req, DEFAULT_LIMIT, MAX_LIMIT)

  const token = readBearer(req)
  const userClient = token ? getSupabaseAsUser(token) : null

  const [followIds, blockedIds] = await Promise.all([
    getFollowingIds(supabase, userId),
    userClient ? getBlockedIds(userClient, userId) : Promise.resolve(new Set<string>()),
  ])

  // El bloqueo excluye en las cuatro pestañas, no sólo en las sugerencias:
  // alguien a quien bloqueaste no debería reaparecer como "cinéfilo destacado".
  const excluded = new Set<string>([userId, ...followIds, ...blockedIds])

  // Las sugerencias dependen de a quién seguís y se ordenan acá; las otras
  // pestañas las ordena la base (`descubrir_usuarios`, en
  // supabase-descubrir-2026-12.sql), que cuenta todo sin tope de filas.
  const ids = tab === 'suggestions' ? await rankBySecondDegree(supabase, followIds, excluded) : null

  const { admin, failure } = requireAdminClient('community/discover')
  if (failure) return jsonError('Server misconfigured', 500)

  // Se pide una de más para saber si hay página siguiente sin un COUNT aparte.
  const { data, error } = await admin.rpc('descubrir_usuarios', {
    p_tab: tab,
    p_excluidos: [...excluded],
    p_desde: page * limit,
    p_cuantos: limit + 1,
    p_ids: ids,
  })
  if (error) {
    console.error('[community/discover]', error.message)
    return jsonError('No se pudo cargar la lista', 500)
  }

  type Row = ProfileRow & {
    bio: string | null
    level: number | null
    points: number | null
    vistas: number
    resenas: number
    listas: number
    seguidores: number
  }
  const rows = (data ?? []) as Row[]
  const hasMore = rows.length > limit

  const users: DiscoverUser[] = rows.slice(0, limit).map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    level: row.level ?? 1,
    points: row.points ?? 0,
    watchedCount: row.vistas,
    reviewCount: row.resenas,
    listCount: row.listas,
    followerCount: row.seguidores,
  }))

  const body: CommunityDiscoverResponse = {
    tab,
    users,
    page,
    limit,
    hasMore,
  }

  return NextResponse.json(body, {
    headers: { ...CORS_HEADERS, ...privateCache(CACHE_SECONDS) },
  })
}
