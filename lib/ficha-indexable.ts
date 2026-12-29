/**
 * Qué fichas de películas y series van al índice de Google.
 *
 * Una ficha con sólo datos de TMDB (sinopsis, reparto, dónde ver) es la misma
 * página que tienen miles de sitios: en diciembre de 2026 Google tenía ~233.000
 * "rastreadas sin indexar", bajó las indexadas de ~2.600 a 199 y AdSense
 * rechazó el sitio por "contenido de poco valor". Desde entonces sólo se
 * indexan las fichas con algo propio de Glynbox; las demás salen con
 * `noindex, follow` (Google sigue los links) y no están en los sitemaps.
 *
 * Es la misma regla para la ficha (`robots`, hreflang) y para los sitemaps
 * (`lib/sitemap.ts`), con los números de `ficha_glynbox`.
 *
 * Desde el 28/12/2026 (bajaron de 199 a 10) no alcanzan las estrellas solas ni
 * las reseñas importadas de Letterboxd, que ya están publicadas allá: de 4.436
 * fichas en castellano, sólo 977 tenían una reseña escrita en Glynbox.
 */

/**
 * Calificaciones reales mínimas (sin onboarding ni modo deslizar) para mostrar
 * la nota en el título, la descripción y el JSON-LD. No deciden el índice.
 */
export const MIN_NOTAS_INDEXABLE = 5

export interface ContenidoPropio {
  /** Reseñas con texto escritas en Glynbox (sin las de Letterboxd). */
  resenas_propias: number
  resenas_en: number
  resenas_pt: number
  recomendaciones: number
}

/** Las reseñas que cuentan en cada idioma. */
const COLUMNA = { es: 'resenas_propias', en: 'resenas_en', pt: 'resenas_pt' } as const

/**
 * En castellano: alguna reseña escrita en Glynbox o una recomendación de creador.
 *
 * En inglés y en portugués las reseñas están en castellano salvo las de
 * @Ferlageok, que tienen traducción: cuentan sólo ésas.
 */
export function esIndexable(d: ContenidoPropio | null | undefined, idioma: 'es' | 'en' | 'pt'): boolean {
  if (!d) return false
  if (d.recomendaciones > 0) return true
  return d[COLUMNA[idioma]] > 0
}

/** El filtro de PostgREST (`or=(…)`) que corresponde a `esIndexable`. */
export function filtroIndexable(idioma: 'es' | 'en' | 'pt'): string {
  return `(recomendaciones.gt.0,${COLUMNA[idioma]}.gt.0)`
}

/** Desde cuántos caracteres una reseña es "larga": los mismos que dan los puntos de reseña larga. */
export const MIN_CARACTERES_RESENA = 200

/**
 * La página de una reseña (`/review/[id]`) va al índice si es larga y está
 * escrita en Glynbox. Las demás ya se leen en la ficha. La misma regla para la
 * página y para el sitemap.
 */
export function esResenaIndexable(r: { body: string | null; origen: string | null }): boolean {
  return r.origen !== 'letterboxd' && (r.body?.trim().length ?? 0) >= MIN_CARACTERES_RESENA
}

/** Las listas públicas con menos títulos que esto van `noindex` y fuera del sitemap. */
export const MIN_ITEMS_LISTA = 3
