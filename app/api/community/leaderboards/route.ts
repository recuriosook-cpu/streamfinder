import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  CORS_HEADERS,
  corsPreflight,
  getSupabase,
  jsonError,
  privateCache,
  PROFILE_COLUMNS,
  requireUserId,
  toCommunityProfile,
  type CommunityProfile,
  type ProfileRow,
} from '@/lib/community-api'
import { enforceRateLimit } from '@/lib/rate-limit'
import { requireAdminClient } from '@/lib/service-role'

/**
 * Rankings de la comunidad: top 20 por categoría y período.
 *
 * La web no tiene rankings —su pestaña "Logros" son 15 logros personales, sin
 * comparación con nadie—, así que esto es nuevo.
 *
 * Cuenta y ordena la base (`ranking_comunidad`, en
 * supabase-descubrir-2026-12.sql), sin tope de filas. Las vistas salen de un
 * conteo que se actualiza cada hora; reseñas y listas, al momento.
 */

export const OPTIONS = corsPreflight

/** Cuántos puestos devuelve. */
const TOP_N = 20

/**
 * Quince minutos, como pide el brief, pero PRIVADA.
 *
 * El ranking en sí es igual para todos y daría para cachearlo en el CDN, pero
 * la respuesta marca la fila del que pregunta (`isCurrentUser`) y agrega su
 * puesto cuando queda fuera del top (`currentUserEntry`). Con `s-maxage`, el
 * CDN cachea por URL y le serviría a un usuario el ranking marcado con el
 * puesto de otro.
 *
 * Si algún día molesta la carga, la salida es partir en dos: el top compartido
 * con `s-maxage` y el puesto propio en otra request privada.
 */
const CACHE_SECONDS = 900

type Period = 'week' | 'month' | 'all'
type Category = 'reviewers' | 'watchers' | 'listmakers'

const PERIODS: Period[] = ['week', 'month', 'all']
const CATEGORIES: Category[] = ['reviewers', 'watchers', 'listmakers']

/** Perfil del ranking: el común más el nivel, que la fila muestra como badge. */
export interface LeaderboardProfile extends CommunityProfile {
  level: number
  points: number
}

export interface LeaderboardEntry {
  /** 1 = primero. */
  rank: number
  profile: LeaderboardProfile
  count: number
  /** `true` en la fila del usuario que pregunta, para resaltarla. */
  isCurrentUser: boolean
}

/**
 * Perfiles del ranking, con nivel.
 *
 * No usa `getProfilesById` porque aquél devuelve el perfil mínimo compartido
 * con el feed; acá hacen falta dos columnas más y no tiene sentido cargárselas
 * a las otras rutas.
 */
async function getLeaderboardProfiles(
  supabase: SupabaseClient,
  ids: string[]
): Promise<Map<string, LeaderboardProfile>> {
  const map = new Map<string, LeaderboardProfile>()
  if (ids.length === 0) return map

  const { data, error } = await supabase
    .from('profiles')
    .select(`${PROFILE_COLUMNS}, level, points`)
    .in('id', [...new Set(ids)])

  if (error) return map

  type Row = ProfileRow & { level: number | null; points: number | null }

  for (const row of (data ?? []) as Row[]) {
    map.set(row.id, {
      ...toCommunityProfile(row),
      level: row.level ?? 1,
      points: row.points ?? 0,
    })
  }
  return map
}

export interface CommunityLeaderboardResponse {
  period: Period
  category: Category
  entries: LeaderboardEntry[]
  /**
   * Puesto del usuario aunque no entre en el top 20, o `null` si no participó.
   * Sin esto, alguien fuera del top no tiene forma de saber cómo va.
   */
  currentUserEntry: LeaderboardEntry | null
}

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, CORS_HEADERS)
  if (limited) return limited

  const supabase = getSupabase()
  if (!supabase) return jsonError('Server misconfigured', 500)

  const userId = await requireUserId(req, supabase)
  if (!userId) return jsonError('Unauthorized', 401)

  const rawPeriod = req.nextUrl.searchParams.get('period') ?? 'all'
  const period: Period = (PERIODS as string[]).includes(rawPeriod)
    ? (rawPeriod as Period)
    : 'all'

  const rawCategory = req.nextUrl.searchParams.get('category') ?? 'reviewers'
  const category: Category = (CATEGORIES as string[]).includes(rawCategory)
    ? (rawCategory as Category)
    : 'reviewers'

  const { admin, failure } = requireAdminClient('community/leaderboards')
  if (failure) return jsonError('Server misconfigured', 500)

  // El top, más la fila propia con su puesto real si quedó más abajo.
  const { data, error } = await admin.rpc('ranking_comunidad', {
    p_categoria: category,
    p_periodo: period,
    p_usuario: userId,
    p_cuantos: TOP_N,
  })
  if (error) {
    console.error('[community/leaderboards]', error.message)
    return jsonError('No se pudo cargar el ranking', 500)
  }
  const rows = (data ?? []) as { puesto: number; usuario: string; cantidad: number }[]

  const profiles = await getLeaderboardProfiles(supabase, rows.map((row) => row.usuario))

  const ranked = rows
    .map((row): LeaderboardEntry | null => {
      const profile = profiles.get(row.usuario)
      if (!profile) return null
      return {
        rank: row.puesto,
        profile,
        count: row.cantidad,
        isCurrentUser: row.usuario === userId,
      }
    })
    .filter((entry): entry is LeaderboardEntry => entry !== null)

  const entries = ranked.filter((entry) => entry.rank <= TOP_N)
  const currentUserEntry = ranked.find((entry) => entry.rank > TOP_N) ?? null

  const body: CommunityLeaderboardResponse = {
    period,
    category,
    entries,
    currentUserEntry,
  }

  return NextResponse.json(body, {
    headers: { ...CORS_HEADERS, ...privateCache(CACHE_SECONDS) },
  })
}
