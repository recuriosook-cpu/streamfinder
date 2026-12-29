// SERVER-ONLY
import type { SupabaseClient } from '@supabase/supabase-js'
import { FERLAGE_ID } from '@/lib/ferlage'
import { caracteres, traducir, usoDeepL } from '@/lib/deepl'

/**
 * Las reseñas de @Ferlageok al inglés (`reviews.body_en`) y al portugués de
 * Brasil (`reviews.body_pt`), con DeepL.
 *
 * - Con `id`: esa reseña, si es de él. La pide el trigger de la base al
 *   publicarla o editarla (supabase-resenas-en-ingles-2026-11.sql).
 * - Sin `id`: las suyas que tienen texto y todavía no tienen traducción, hasta
 *   `limite` por idioma. Es el barrido de respaldo (pg_cron, cada hora) y la
 *   carga inicial.
 *
 * Nunca pasa el plan gratis de DeepL: antes de traducir mira cuánto se usó en
 * el mes y corta al llegar al 90 %. Lo que queda sin traducir sale en
 * castellano hasta que el cupo se renueva y el barrido lo toma solo. Primero el
 * inglés, que es lo que ya había.
 *
 * La traducción se guarda sólo si el texto en castellano sigue siendo el que
 * se tradujo: si la editó mientras tanto, la vuelta siguiente traduce la nueva.
 * Guardar una traducción no toca `updated_at` (el trigger de la base lo
 * excluye), así que no cambia la imagen para compartir ni el `lastmod` del
 * sitemap.
 */

const DESTINOS = [
  { columna: 'body_en', deepl: 'EN-US' },
  { columna: 'body_pt', deepl: 'PT-BR' },
] as const

/** Hasta qué parte del cupo del mes se usa. */
const TOPE = 0.9

export interface ResultadoTraduccion {
  traducidas: number
  pendientes: number
  caracteres: number
  /** Se dejó de traducir porque se llegó al tope del mes. */
  sinCupo: boolean
}

export async function traducirResenas(
  admin: SupabaseClient,
  { id, limite = 50 }: { id?: string; limite?: number } = {},
): Promise<ResultadoTraduccion> {
  const r: ResultadoTraduccion = { traducidas: 0, pendientes: 0, caracteres: 0, sinCupo: false }
  // Se pregunta una sola vez, y sólo si hay algo para traducir.
  let quedan: number | null = null

  for (const { columna, deepl } of DESTINOS) {
    // También con `id`, sólo si falta: el trigger avisa una vez por edición y
    // la traducción vieja ya quedó en NULL (`reviews_body_en_vieja`).
    let q = admin.from('reviews').select('id, body').eq('user_id', FERLAGE_ID).not('body', 'is', null).is(columna, null)
    q = id ? q.eq('id', id) : q.order('created_at').limit(limite)
    const { data, error } = await q
    if (error?.code === '42703') {
      console.warn(`[traducir-resenas] falta la columna ${columna}: correr supabase-portugues-web-2026-12-28.sql`)
      continue
    }
    if (error) throw new Error(`reviews: ${error.message}`)

    const filas = ((data ?? []) as { id: string; body: string }[]).filter(f => f.body.trim())
    if (filas.length === 0) continue

    if (quedan === null) {
      const { usados, limite: cupo } = await usoDeepL()
      quedan = Math.floor(cupo * TOPE) - usados
    }
    const entran: typeof filas = []
    for (const f of filas) {
      if (f.body.length > quedan) { r.sinCupo = true; break }
      quedan -= f.body.length
      entran.push(f)
    }

    // De a 20 reseñas: si algo se corta, lo ya traducido queda guardado y no se vuelve a gastar.
    for (let i = 0; i < entran.length; i += 20) {
      const tanda = entran.slice(i, i + 20)
      const textos = tanda.map(f => f.body)
      const traducciones = await traducir(textos, deepl)
      r.caracteres += caracteres(textos)
      for (const [k, f] of tanda.entries()) {
        const { data: guardada, error: e } = await admin
          .from('reviews')
          .update({ [columna]: traducciones[k] })
          .eq('id', f.id)
          .eq('body', f.body)
          .select('id')
        if (e) throw new Error(`guardar ${f.id}: ${e.message}`)
        if (guardada?.length) r.traducidas++
      }
    }

    // Cuántas siguen sin traducir, para saber si hace falta otra vuelta.
    const { count } = await admin.from('reviews').select('id', { count: 'exact', head: true })
      .eq('user_id', FERLAGE_ID).not('body', 'is', null).neq('body', '').is(columna, null)
    r.pendientes += count ?? 0
  }

  if (r.sinCupo) console.warn('[traducir-resenas] sin cupo de DeepL este mes: quedan', r.pendientes)
  return r
}
