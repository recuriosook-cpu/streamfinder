// SERVER-ONLY — escribe con la service role.

import type { SupabaseClient } from '@supabase/supabase-js'
import { enParalelo } from './cron-tmdb'

/**
 * Guarda de TMDB lo que necesita el Wrapped: duración, los 10 primeros del
 * reparto y, en películas, el director (supabase-tmdb-wrapped-2026-12.sql).
 * Un pedido por título (`append_to_response` trae los créditos en el mismo)
 * y uno por temporada con episodios marcados, para la duración de cada
 * episodio. Lo usan el script de una vez (`scripts/completar-tmdb-wrapped.ts`)
 * y el cron de cada hora (`/api/cron/tmdb-wrapped`), que completa lo nuevo.
 *
 * Lo que TMDB no tiene queda guardado como no encontrado y no se vuelve a
 * pedir hasta dentro de 30 días. Si el pedido falla por otra cosa (red, 429
 * repetido), no se guarda nada y se reintenta en la próxima corrida.
 */

/** Pedidos a TMDB a la vez. Su límite es ~50 por segundo; con más empieza a dar 429. */
const A_LA_VEZ = 8

/** Títulos por tanda: una lectura de faltantes y una escritura por tanda. */
const POR_TANDA = 200

/** Del reparto se guardan los primeros: más abajo hay extras que desvirtúan "el más visto". */
const REPARTO = 10

interface Persona { id: number; name: string; gender?: number; profile_path?: string | null }
interface Reparto extends Persona { order?: number }
interface Equipo extends Persona { job?: string }

interface FichaPelicula {
  runtime?: number | null
  credits?: { cast?: Reparto[]; crew?: Equipo[] }
}
interface FichaSerie {
  episode_run_time?: number[]
  last_episode_to_air?: { runtime?: number | null } | null
  number_of_episodes?: number | null
  number_of_seasons?: number | null
  aggregate_credits?: { cast?: Reparto[] }
}
interface FichaTemporada { episodes?: { episode_number: number; runtime?: number | null }[] }

type Respuesta<T> = { estado: 'ok'; json: T } | { estado: 'no-existe' } | { estado: 'error' }

/**
 * Como `tmdbJson`, pero distingue "TMDB no lo tiene" (404: se guarda como no
 * encontrado) de "falló" (no se guarda, se reintenta).
 */
async function pedir<T>(ruta: string, params: Record<string, string> = {}): Promise<Respuesta<T>> {
  const key = process.env.NEXT_PUBLIC_TMDB_API_KEY
  if (!key) return { estado: 'error' }
  const qs = new URLSearchParams({ api_key: key, ...params })
  for (let intento = 0; intento < 3; intento++) {
    try {
      const res = await fetch(`https://api.themoviedb.org/3${ruta}?${qs}`, { cache: 'no-store' })
      if (res.status === 429) {
        await new Promise(r => setTimeout(r, 1500 * (intento + 1)))
        continue
      }
      if (res.status === 404) return { estado: 'no-existe' }
      if (!res.ok) return { estado: 'error' }
      return { estado: 'ok', json: (await res.json()) as T }
    } catch {
      return { estado: 'error' }
    }
  }
  return { estado: 'error' }
}

const minutos = (n: number | null | undefined) => (typeof n === 'number' && n > 0 ? Math.round(n) : null)

function persona(p: Persona) {
  return { person_id: p.id, nombre: p.name, genero: p.gender ?? 0, foto: p.profile_path ?? null }
}

function repartoPrincipal(cast: Reparto[] = []) {
  return [...cast]
    .filter(p => p?.id && p.name)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
    .slice(0, REPARTO)
}

interface Titulo { media_type: 'movie' | 'tv'; media_id: number }

async function fichaDeTitulo(t: Titulo) {
  if (t.media_type === 'movie') {
    const r = await pedir<FichaPelicula>(`/movie/${t.media_id}`, { append_to_response: 'credits' })
    if (r.estado === 'error') return null
    if (r.estado === 'no-existe') return { ...t, encontrado: false, personas: [], creditos: [] }
    const reparto = repartoPrincipal(r.json.credits?.cast)
    const directores = (r.json.credits?.crew ?? []).filter(p => p?.id && p.name && p.job === 'Director')
    return {
      ...t,
      encontrado: true,
      runtime: minutos(r.json.runtime),
      personas: [...reparto, ...directores].map(persona),
      creditos: [
        ...reparto.map((p, i) => ({ person_id: p.id, rol: 'reparto', orden: i })),
        ...directores.map((p, i) => ({ person_id: p.id, rol: 'director', orden: i })),
      ],
    }
  }
  const r = await pedir<FichaSerie>(`/tv/${t.media_id}`, { append_to_response: 'aggregate_credits' })
  if (r.estado === 'error') return null
  if (r.estado === 'no-existe') return { ...t, encontrado: false, personas: [], creditos: [] }
  const tiempos = (r.json.episode_run_time ?? []).filter(n => n > 0)
  const reparto = repartoPrincipal(r.json.aggregate_credits?.cast)
  return {
    ...t,
    encontrado: true,
    // `episode_run_time` viene vacío en muchas series nuevas: el último episodio emitido sirve igual.
    runtime_episodio: minutos(tiempos.length
      ? tiempos.reduce((a, b) => a + b, 0) / tiempos.length
      : r.json.last_episode_to_air?.runtime),
    episodios: r.json.number_of_episodes ?? null,
    temporadas: r.json.number_of_seasons ?? null,
    personas: reparto.map(persona),
    creditos: reparto.map((p, i) => ({ person_id: p.id, rol: 'reparto', orden: i })),
  }
}

async function fichaDeTemporada(s: { serie_id: number; temporada: number }) {
  const r = await pedir<FichaTemporada>(`/tv/${s.serie_id}/season/${s.temporada}`)
  if (r.estado === 'error') return null
  if (r.estado === 'no-existe') return { ...s, encontrado: false, runtimes: {} }
  const runtimes: Record<string, number> = {}
  for (const e of r.json.episodes ?? []) {
    const m = minutos(e.runtime)
    if (m) runtimes[String(e.episode_number)] = m
  }
  return { ...s, encontrado: true, runtimes }
}

export interface ResultadoTmdbWrapped {
  titulos: number
  guardados: number
  noExisten: number
  fallaron: number
  temporadas: number
  temporadasFallaron: number
}

export async function completarTmdbWrapped(
  admin: SupabaseClient,
  opciones: {
    anio: number
    maxTitulos?: number
    maxTemporadas?: number
    alAvanzar?: (r: ResultadoTmdbWrapped) => void
  },
): Promise<ResultadoTmdbWrapped> {
  const r: ResultadoTmdbWrapped = { titulos: 0, guardados: 0, noExisten: 0, fallaron: 0, temporadas: 0, temporadasFallaron: 0 }
  const maxTitulos = opciones.maxTitulos ?? Infinity
  const maxTemporadas = opciones.maxTemporadas ?? Infinity

  // Títulos. Lo guardado deja de aparecer en faltantes; lo que falló sigue
  // ahí, así que se saltea con `range` para no pedirlo de nuevo en esta corrida.
  while (r.titulos < maxTitulos) {
    const cuantos = Math.min(POR_TANDA, maxTitulos - r.titulos)
    const { data, error } = await admin
      .rpc('tmdb_wrapped_faltantes', { p_anio: opciones.anio, p_limite: r.fallaron + cuantos })
      .range(r.fallaron, r.fallaron + cuantos - 1)
    if (error) throw new Error(`tmdb_wrapped_faltantes: ${error.message}`)
    const tanda = (data ?? []) as Titulo[]
    if (tanda.length === 0) break
    r.titulos += tanda.length

    const fichas = await enParalelo(tanda, A_LA_VEZ, fichaDeTitulo)
    const listas = fichas.filter(f => f !== null)
    r.fallaron += fichas.length - listas.length
    r.noExisten += listas.filter(f => !f.encontrado).length
    if (listas.length > 0) {
      const { error: e } = await admin.rpc('tmdb_wrapped_guardar', { p_titulos: listas, p_temporadas: [] })
      if (e) throw new Error(`tmdb_wrapped_guardar: ${e.message}`)
      r.guardados += listas.length
    }
    opciones.alAvanzar?.(r)
    if (listas.length === 0) break // toda la tanda falló: TMDB caído o sin clave
  }

  // Temporadas con episodios marcados.
  while (r.temporadas < maxTemporadas) {
    const cuantos = Math.min(POR_TANDA, maxTemporadas - r.temporadas)
    const { data, error } = await admin
      .rpc('tmdb_wrapped_temporadas_faltantes', { p_anio: opciones.anio, p_limite: r.temporadasFallaron + cuantos })
      .range(r.temporadasFallaron, r.temporadasFallaron + cuantos - 1)
    if (error) throw new Error(`tmdb_wrapped_temporadas_faltantes: ${error.message}`)
    const tanda = (data ?? []) as { serie_id: number; temporada: number }[]
    if (tanda.length === 0) break
    r.temporadas += tanda.length

    const fichas = await enParalelo(tanda, A_LA_VEZ, fichaDeTemporada)
    const listas = fichas.filter(f => f !== null)
    r.temporadasFallaron += fichas.length - listas.length
    if (listas.length > 0) {
      const { error: e } = await admin.rpc('tmdb_wrapped_guardar', { p_titulos: [], p_temporadas: listas })
      if (e) throw new Error(`tmdb_wrapped_guardar: ${e.message}`)
    }
    opciones.alAvanzar?.(r)
    if (listas.length === 0) break
  }

  return r
}

/** Para el cron: el año en curso y, en enero, también el anterior. */
export function aniosAActualizar(ahora = new Date()): number[] {
  const ar = new Date(ahora.getTime() - 3 * 60 * 60 * 1000) // Argentina, UTC-3 todo el año
  const anio = ar.getUTCFullYear()
  return ar.getUTCMonth() === 0 ? [anio, anio - 1] : [anio]
}
