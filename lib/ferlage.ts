import type { Idioma } from '@/lib/idioma'

/**
 * @Ferlageok, el curador de Glynbox. Sus reseñas van primero en cada ficha y
 * tienen versión en inglés (`reviews.body_en`, supabase-resenas-en-ingles-2026-11.sql).
 *
 * El id y no el username: la ficha lo usa para pedir su reseña en la misma
 * vuelta que las demás, sin una consulta antes a `profiles`.
 */
export const FERLAGE_ID = '6c76de2c-8600-4fb0-bc62-75a1746f40b9'
export const FERLAGE_USUARIO = 'Ferlageok'

/** El texto a mostrar: en las fichas en inglés, la traducción de sus reseñas si la hay. */
export function textoDeResena(r: { user_id: string; body: string | null; body_en?: string | null }, idioma: Idioma): string | null {
  if (idioma === 'en' && r.user_id === FERLAGE_ID && r.body_en?.trim()) return r.body_en
  return r.body
}
