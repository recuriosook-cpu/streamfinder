/**
 * El castellano de TMDB: latino (`es-MX`) para todos y de España (`es-ES`) para
 * quien eligió ese país. `es-AR` no sirve: TMDB no tiene nada cargado ahí y
 * contesta con lo de España ("A todo gas" en lugar de "Rápido y furioso").
 *
 * Cuando a `es-MX` le falta algo, TMDB no prueba con España: el título vuelve en
 * el idioma original y la sinopsis, vacía. `fetchTmdb` lo completa: latino,
 * después España, después el original.
 *
 * Una excepción: si el original está en inglés, el título queda como vino. En
 * Latinoamérica muchas se estrenan con el nombre en inglés ("Avengers: Endgame",
 * "Deadpool & Wolverine") y TMDB lo anota dejando vacío el título de México; ir
 * a España ahí traería "Vengadores" y "Deadpool y Lobezno".
 *
 * La app tiene la misma regla en `src/lib/tmdbCastellano.ts`.
 */

export const LATINO = 'es-MX'
export const DE_ESPANA = 'es-ES'

interface Titulo {
  id?: number
  title?: string
  name?: string
  original_title?: string
  original_name?: string
  original_language?: string
  overview?: string | null
}
interface Episodio { episode_number: number; name?: string | null; overview?: string | null }
interface Video { type?: string; site?: string }
type Pagina = Titulo & {
  results?: unknown[]
  cast?: unknown[]
  crew?: unknown[]
  parts?: unknown[]
  combined_credits?: { cast?: unknown[]; crew?: unknown[] }
  seasons?: { season_number: number; name?: string; overview?: string | null }[]
  episodes?: Episodio[]
}

const vacio = (s: string | null | undefined) => !s?.trim()
const SIN_NOMBRE = /^Episodio \d+$/

/** El título que vino es el original, sin traducir, y no es inglés ni castellano. */
export function sinTraducir(t: Titulo): boolean {
  const original = t.original_title ?? t.original_name
  return !!original && !!t.original_language && t.original_language !== 'en' && t.original_language !== 'es'
    && (t.title ?? t.name) === original
}

const esTitulo = (t: Titulo) => (t.original_title ?? t.original_name) !== undefined && !!t.original_language

/** La película o serie de la respuesta, o todas las de la lista. */
function titulosDe(p: Pagina): Titulo[] {
  const listas = [p.results, p.cast, p.crew, p.parts, p.combined_credits?.cast, p.combined_credits?.crew]
  return [p, ...listas.flatMap(l => (l ?? []) as Titulo[])].filter(esTitulo)
}

const clave = (t: Titulo) => `${t.original_title !== undefined ? 'movie' : 'tv'}:${t.id}`

/**
 * Lo que España tenía (o no) de los títulos ya consultados. Sin esto cada
 * página de una lista pediría de nuevo por los mismos ("Naruto" no tiene
 * traducción en ningún lado).
 */
const conocidos = new Map<string, { titulo?: string; sinopsis?: string | null }>()
const TOPE_CONOCIDOS = 5000

function completar(t: Titulo): void {
  const c = conocidos.get(clave(t))
  if (!c) return
  if (c.titulo && sinTraducir(t)) {
    if (t.title !== undefined) t.title = c.titulo
    else t.name = c.titulo
  }
  if (vacio(t.overview) && !vacio(c.sinopsis)) t.overview = c.sinopsis
}

/** Completa `latino` con España. `pedir` trae la misma respuesta en `es-ES`, o `null`. */
export async function completarConEspana<T>(ruta: string, latino: T, pedir: () => Promise<T | null>): Promise<T> {
  const p = latino as Pagina

  if (ruta.endsWith('/videos')) {
    const hay = ((p.results ?? []) as Video[]).some(v => v.type === 'Trailer' && v.site === 'YouTube')
    return hay ? latino : (await pedir()) ?? latino
  }

  const incompletos = titulosDe(p).filter(t => sinTraducir(t) || vacio(t.overview))
  const falta = incompletos.some(t => !conocidos.has(clave(t)))
    || (p.parts !== undefined && vacio(p.overview))
    || (p.episodes !== undefined && (vacio(p.overview) || p.episodes.some(e => vacio(e.overview) || SIN_NOMBRE.test(e.name ?? ''))))
  const es = falta ? (await pedir()) as Pagina | null : null

  if (es) {
    if (conocidos.size > TOPE_CONOCIDOS) conocidos.clear()
    for (const t of incompletos) conocidos.set(clave(t), {})
    for (const t of titulosDe(es)) conocidos.set(clave(t), { titulo: t.title ?? t.name, sinopsis: t.overview })
    // Las sagas y las temporadas no son títulos: se completan solas.
    if (vacio(p.overview) && !vacio(es.overview)) p.overview = es.overview
    const episodios = new Map((es.episodes ?? []).map(e => [e.episode_number, e]))
    for (const e of p.episodes ?? []) {
      const otro = episodios.get(e.episode_number)
      if (vacio(e.overview) && otro) e.overview = otro.overview
      if (SIN_NOMBRE.test(e.name ?? '') && otro?.name) e.name = otro.name
    }
    const temporadas = new Map((es.seasons ?? []).map(s => [s.season_number, s]))
    for (const s of p.seasons ?? []) if (vacio(s.overview)) s.overview = temporadas.get(s.season_number)?.overview ?? s.overview
  }
  incompletos.forEach(completar)
  return latino
}

/**
 * `fetch` para TMDB. En latino completa lo que falte; en cualquier otro idioma
 * es `fetch` tal cual. El segundo pedido lleva el mismo `init` (y su caché).
 */
export async function fetchTmdb(direccion: string | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(direccion)
  const res = await fetch(url.toString(), init)
  if (!res.ok || url.searchParams.get('language') !== LATINO) return res
  const latino = (await res.json()) as unknown
  const completo = await completarConEspana(url.pathname, latino, async () => {
    url.searchParams.set('language', DE_ESPANA)
    try {
      const otra = await fetch(url.toString(), init)
      return otra.ok ? ((await otra.json()) as unknown) : null
    } catch {
      return null
    }
  })
  return new Response(JSON.stringify(completo), { headers: { 'Content-Type': 'application/json' } })
}
