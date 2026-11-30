// SERVER-ONLY
import type { SupabaseClient } from '@supabase/supabase-js'
import { FERLAGE_ID } from '@/lib/ferlage'
import { traducirAlIngles } from '@/lib/deepl'

/**
 * Las reseñas de @Ferlageok al inglés (`reviews.body_en`), con DeepL.
 *
 * - Con `id`: esa reseña, si es de él. La pide el trigger de la base al
 *   publicarla o editarla (supabase-resenas-en-ingles-2026-11.sql).
 * - Sin `id`: las suyas que tienen texto y todavía no tienen traducción, hasta
 *   `limite`. Es el barrido de respaldo (pg_cron, cada hora) y la carga inicial.
 *
 * La traducción se guarda sólo si el texto en castellano sigue siendo el que
 * se tradujo: si la editó mientras tanto, la vuelta siguiente traduce la nueva.
 * Guardar `body_en` no toca `updated_at` (el trigger de la base lo excluye),
 * así que no cambia la imagen para compartir ni el `lastmod` del sitemap.
 */
export async function traducirResenas(
  admin: SupabaseClient,
  { id, limite = 50 }: { id?: string; limite?: number } = {},
): Promise<{ traducidas: number; pendientes: number; caracteres: number }> {
  let q = admin.from('reviews').select('id, body').eq('user_id', FERLAGE_ID).not('body', 'is', null)
  q = id ? q.eq('id', id) : q.is('body_en', null).order('created_at').limit(limite)
  const { data, error } = await q
  if (error) throw new Error(`reviews: ${error.message}`)

  const filas = ((data ?? []) as { id: string; body: string }[]).filter(f => f.body.trim())
  if (filas.length === 0) return { traducidas: 0, pendientes: 0, caracteres: 0 }

  const traducciones = await traducirAlIngles(filas.map(f => f.body))

  let traducidas = 0
  for (const [k, f] of filas.entries()) {
    const { data: guardada, error: e } = await admin
      .from('reviews')
      .update({ body_en: traducciones[k] })
      .eq('id', f.id)
      .eq('body', f.body)
      .select('id')
    if (e) throw new Error(`guardar ${f.id}: ${e.message}`)
    if (guardada?.length) traducidas++
  }

  // Cuántas siguen sin traducir, para saber si hace falta otra vuelta.
  const { count } = await admin.from('reviews').select('id', { count: 'exact', head: true })
    .eq('user_id', FERLAGE_ID).not('body', 'is', null).neq('body', '').is('body_en', null)

  return {
    traducidas,
    pendientes: count ?? 0,
    caracteres: filas.reduce((n, f) => n + f.body.length, 0),
  }
}
