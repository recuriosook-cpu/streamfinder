/**
 * "Mi Top 3 de Glynbox" (`pinned_favorites`), la misma regla que la app
 * (`acomodarTop` en `lib/library.ts` de glynbox-mobile) y que la imagen para
 * compartir (`loadShareTop5`): las tres primeras por orden de slot.
 */
export const LUGARES_TOP3 = 3

/**
 * Qué va en cada lugar; `null` es uno libre, y su slot es su posición (1 a 3).
 *
 * Hasta diciembre de 2026 eran 4: la cuarta de quien ya la tenía sigue en la
 * base y sólo aparece si hay menos de tres antes. Ocupa el último lugar y
 * conserva su `slot`, que es el que hay que editar o borrar. `fijadas` viene
 * ordenado por slot.
 */
export function acomodarTop<T extends { slot: number }>(fijadas: T[]): (T | null)[] {
  const lugares = Array<T | null>(LUGARES_TOP3).fill(null)
  let tope = LUGARES_TOP3
  for (const fijada of fijadas.slice(0, LUGARES_TOP3).reverse()) {
    const lugar = Math.min(fijada.slot, tope)
    lugares[lugar - 1] = fijada
    tope = lugar - 1
  }
  return lugares
}
