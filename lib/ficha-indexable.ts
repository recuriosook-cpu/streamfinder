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
 * Medido el 2026-12-14 (18.694 títulos con alguna actividad): con 5
 * calificaciones reales, 3.883 fichas en castellano y 2.824 en inglés. Con 3,
 * 4.733; con 10, 3.164.
 */

/** Calificaciones reales mínimas (sin onboarding ni modo deslizar). La misma que pide el JSON-LD. */
export const MIN_NOTAS_INDEXABLE = 5

export interface ContenidoPropio {
  notas: number
  resenas: number
  resenas_en: number
  recomendaciones: number
}

/**
 * En castellano: alguna reseña con texto, una recomendación de creador o
 * `MIN_NOTAS_INDEXABLE` calificaciones reales.
 *
 * En inglés las reseñas están en castellano salvo las de @Ferlageok, que
 * tienen traducción: cuentan sólo ésas.
 */
export function esIndexable(d: ContenidoPropio | null | undefined, idioma: 'es' | 'en'): boolean {
  if (!d) return false
  if (d.notas >= MIN_NOTAS_INDEXABLE || d.recomendaciones > 0) return true
  return idioma === 'en' ? d.resenas_en > 0 : d.resenas > 0
}

/** El filtro de PostgREST (`or=(…)`) que corresponde a `esIndexable`. */
export function filtroIndexable(idioma: 'es' | 'en'): string {
  return `(notas.gte.${MIN_NOTAS_INDEXABLE},recomendaciones.gt.0,${idioma === 'en' ? 'resenas_en' : 'resenas'}.gt.0)`
}

/** Las listas públicas con menos títulos que esto van `noindex` y fuera del sitemap. */
export const MIN_ITEMS_LISTA = 3
