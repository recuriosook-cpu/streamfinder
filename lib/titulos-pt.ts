import { unstable_cache } from 'next/cache'

/**
 * El título y el póster en portugués de títulos que la base guarda en
 * castellano (los estrenos, la ruleta, las reseñas de la portada).
 *
 * TMDB no los da de a muchos: es un pedido por título. Por eso se guarda el
 * resultado entero, reducido, en UNA entrada del Data Cache por lista y por una
 * semana, y no la respuesta de cada título.
 */

export interface TituloPt { titulo: string; poster: string | null }
export interface RefTitulo { tipo: 'movie' | 'tv'; id: number }

const SEMANA = 7 * 24 * 60 * 60
/** TMDB corta cerca de los 40 pedidos por segundo. */
const TANDA = 25

const pedirTitulos = unstable_cache(
  async (claves: string[]): Promise<Record<string, TituloPt>> => {
    const salida: Record<string, TituloPt> = {}
    let fallas = 0
    for (let i = 0; i < claves.length; i += TANDA) {
      await Promise.all(claves.slice(i, i + TANDA).map(async clave => {
        try {
          const res = await fetch(
            `https://api.themoviedb.org/3/${clave}?api_key=${process.env.NEXT_PUBLIC_TMDB_API_KEY}&language=pt-BR`,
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
    if (fallas > claves.length / 10) throw new Error(`títulos en portugués: fallaron ${fallas} de ${claves.length}`)
    return salida
  },
  ['titulos-pt'],
  { revalidate: SEMANA },
)

/** Por `tipo/id`. Lo que falte queda en castellano; nunca tira. */
export async function titulosPt(refs: RefTitulo[]): Promise<Record<string, TituloPt>> {
  const claves = [...new Set(refs.map(r => `${r.tipo}/${r.id}`))].sort()
  if (claves.length === 0) return {}
  try {
    return await pedirTitulos(claves)
  } catch (e) {
    console.error('[titulos-pt]', (e as Error).message)
    return {}
  }
}
