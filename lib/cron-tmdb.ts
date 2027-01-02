// SERVER-ONLY — lo usan los crons y el feed de Comunidad (`lib/feed-extras.ts`).

/**
 * Lo que comparten los avisos del cron diario (`lib/avisos-famosos.ts` y
 * `lib/disponibilidad.ts`): pedirle a TMDB sin pasar por el caché de datos de
 * Vercel, ir de a varios pedidos a la vez sin pasarse, y el día de Argentina.
 *
 * `cache: 'no-store'` no es un detalle: el caché de datos de Vercel se cobra
 * por escritura, y fue lo que pausó el proyecto en septiembre de 2026 (ver el
 * encabezado de `app/movie/[id]/ficha.tsx`). Un cron que lee cientos de fichas
 * por día no tiene nada que guardar ahí.
 */

import { fetchTmdb } from './tmdb-castellano'

const TMDB = 'https://api.themoviedb.org/3'

/**
 * Un GET a TMDB. `null` si falla o no hay clave: quien llama saltea ese dato.
 *
 * Sin `revalidate` no pasa por el caché de datos (lo de arriba). Con
 * `revalidate`, sí: es para quien pide siempre las mismas pocas URLs desde una
 * ruta que se llama mucho (el feed de Comunidad), donde cada escritura se lee
 * cientos de veces. Nunca para un cron que recorre ids distintos. Next sólo
 * guarda las respuestas 200: un 429 o un 404 no queda cacheado.
 */
export async function tmdbJson<T>(
  ruta: string,
  params: Record<string, string> = {},
  opciones: { revalidate?: number } = {},
): Promise<T | null> {
  return (await tmdbConEstado<T>(ruta, params, opciones)).json
}

/** Lo mismo, con el código de respuesta: `404` es "no existe más", `0` es "no contestó". */
export async function tmdbConEstado<T>(
  ruta: string,
  params: Record<string, string> = {},
  opciones: { revalidate?: number } = {},
): Promise<{ json: T | null; estado: number }> {
  const key = process.env.NEXT_PUBLIC_TMDB_API_KEY
  if (!key) return { json: null, estado: 0 }
  const qs = new URLSearchParams({ api_key: key, ...params })
  const cache: RequestInit = opciones.revalidate
    ? { next: { revalidate: opciones.revalidate } }
    : { cache: 'no-store' }
  for (let intento = 0; intento < 2; intento++) {
    try {
      const res = await fetchTmdb(`${TMDB}${ruta}?${qs}`, cache)
      if (res.status === 429) {
        // Límite de TMDB: se espera un poco y se reintenta una vez.
        await new Promise(r => setTimeout(r, 1500))
        continue
      }
      return { json: res.ok ? ((await res.json()) as T) : null, estado: res.status }
    } catch {
      return { json: null, estado: 0 }
    }
  }
  return { json: null, estado: 429 }
}

/** Letras latinas, números y signos: lo que se puede leer en portugués. */
const EN_LATINO = /^[\u0000-\u024F\u1E00-\u1EFF\u2000-\u2BFF]*$/

/**
 * El título de TMDB en portugués de Brasil, para lo que la base sólo guarda en
 * castellano e inglés. `null` si no responde, o si no está traducido y TMDB
 * devolvió el original en otro alfabeto: quien llama usa el de inglés.
 */
export async function tituloEnPortugues(
  tipo: 'movie' | 'tv',
  id: number | string,
  opciones: { revalidate?: number } = {},
): Promise<string | null> {
  const json = await tmdbJson<{ title?: string; name?: string }>(`/${tipo}/${id}`, { language: 'pt-BR' }, opciones)
  const titulo = (json?.title ?? json?.name)?.trim()
  return titulo && EN_LATINO.test(titulo) ? titulo : null
}

/** `fn` sobre cada item, de a `cuantos` a la vez, en el orden original. */
export async function enParalelo<T, R>(items: T[], cuantos: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const salida: R[] = new Array(items.length)
  let siguiente = 0
  async function trabajador() {
    while (siguiente < items.length) {
      const i = siguiente++
      salida[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(cuantos, items.length) }, trabajador))
  return salida
}

/** Argentina no tiene horario de verano: siempre UTC-3. */
const AR_OFFSET_MS = 3 * 60 * 60 * 1000

/** `YYYY-MM-DD` en Argentina, hoy o `dias` atrás (negativo = adelante). */
export function diaArgentina(dias = 0, ahora = Date.now()): string {
  return new Date(ahora - AR_OFFSET_MS - dias * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}
