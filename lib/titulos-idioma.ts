import { unstable_cache } from 'next/cache'
import { fetchTmdb } from '@/lib/tmdb-castellano'
import { idiomaTmdb, type Idioma } from '@/lib/idioma'

/**
 * El título y el póster en portugués o en inglés de títulos que la base guarda en
 * castellano (los estrenos, la ruleta, las reseñas de la portada).
 *
 * TMDB no los da de a muchos: es un pedido por título. Por eso se guarda el
 * resultado entero, reducido, en UNA entrada del Data Cache por lista y por una
 * semana, y no la respuesta de cada título.
 */

export interface TituloTmdb { titulo: string; poster: string | null }
export interface RefTitulo { tipo: 'movie' | 'tv'; id: number }

const SEMANA = 7 * 24 * 60 * 60
/** TMDB corta cerca de los 40 pedidos por segundo. */
const TANDA = 25

const pedirTitulos = unstable_cache(
  async (claves: string[], language: string): Promise<Record<string, TituloTmdb>> => {
    const salida: Record<string, TituloTmdb> = {}
    let fallas = 0
    for (let i = 0; i < claves.length; i += TANDA) {
      await Promise.all(claves.slice(i, i + TANDA).map(async clave => {
        try {
          const res = await fetchTmdb(
            `https://api.themoviedb.org/3/${clave}?api_key=${process.env.NEXT_PUBLIC_TMDB_API_KEY}&language=${language}`,
            { cache: 'no-store', signal: AbortSignal.timeout(6000) },
          )
          if (res.status === 404) return
          if (!res.ok) throw new Error(`TMDB ${res.status}`)
          const d = (await res.json()) as { title?: string; name?: string; poster_path?: string | null }
          const titulo = (d.title ?? d.name)?.trim()
          if (titulo) salida[clave] = { titulo, poster: d.poster_path ?? null }
        } catch {
          fallas++
        }
      }))
    }
    // Con TMDB caído no se guarda por una semana una lista a medias.
    if (fallas > claves.length / 10) throw new Error(`títulos en ${language}: fallaron ${fallas} de ${claves.length}`)
    return salida
  },
  ['titulos-idioma'],
  { revalidate: SEMANA },
)

/** Por `tipo/id`. Lo que falte queda en castellano; nunca tira. */
export async function titulosEn(refs: RefTitulo[], idioma: Idioma): Promise<Record<string, TituloTmdb>> {
  const claves = [...new Set(refs.map(r => `${r.tipo}/${r.id}`))].sort()
  if (claves.length === 0) return {}
  try {
    return await pedirTitulos(claves, idiomaTmdb(idioma))
  } catch (e) {
    console.error('[titulos-idioma]', (e as Error).message)
    return {}
  }
}
