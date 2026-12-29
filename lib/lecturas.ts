import { localeDe, type Idioma } from '@/lib/idioma'

/**
 * Lo que viene embebido con cada reseña: `resena_lecturas_total` y
 * `resenas_destacadas` son uno a uno con `reviews` (su clave es `review_id`),
 * así que PostgREST manda un objeto o `null`.
 */
export interface ExtrasResena {
  resena_lecturas_total?: { lecturas: number } | null
  resenas_destacadas?: { elegida_en: string } | null
}

/** Las columnas de una reseña con sus me gusta, sus lecturas y si es la destacada. */
export const RESENA_COMPLETA =
  '*, review_likes(user_id), resena_lecturas_total(lecturas), resenas_destacadas(elegida_en)' as const

/** Lo mismo, sólo la destacada de su título. */
export const RESENA_DESTACADA =
  '*, review_likes(user_id), resena_lecturas_total(lecturas), resenas_destacadas!inner(elegida_en)' as const

export const lecturasDe = (r: ExtrasResena): number => r.resena_lecturas_total?.lecturas ?? 0
export const esDestacada = (r: ExtrasResena): boolean => !!r.resenas_destacadas

/** "120 lecturas". */
export function textoLecturas(n: number, idioma: Idioma = 'es'): string {
  const num = n.toLocaleString(localeDe(idioma))
  if (idioma === 'en') return `${num} ${n === 1 ? 'read' : 'reads'}`
  if (idioma === 'pt') return `${num} ${n === 1 ? 'leitura' : 'leituras'}`
  return `${num} ${n === 1 ? 'lectura' : 'lecturas'}`
}

/** La destacada primero, después la de @Ferlageok, y el resto como venía, sin repetir. */
export function ordenarResenas<T extends { id: string }>(destacada: T | null, ferlage: T | null, lista: T[]): T[] {
  const vistas = new Set<string>()
  return [destacada, ferlage, ...lista].filter((r): r is T => {
    if (!r || vistas.has(r.id)) return false
    vistas.add(r.id)
    return true
  })
}
