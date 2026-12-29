import type { SupabaseClient } from '@supabase/supabase-js'
import { FERLAGE_ID } from '@/lib/ferlage'
import type { Idioma } from '@/lib/idioma'

/**
 * Le pone `body_pt` (la traducción al portugués) a las reseñas de @Ferlageok que
 * haya en `filas`, sólo si la página está en portugués. Va en un pedido aparte
 * para que un problema con la traducción nunca deje a la página sin reseñas: en
 * ese caso se ve el texto en castellano.
 */
export async function ponerPortugues(
  supabase: SupabaseClient,
  filas: { id: string; user_id: string; body_pt?: string | null }[] | null | undefined,
  idioma: Idioma,
): Promise<void> {
  if (idioma !== 'pt') return
  const suyas = (filas ?? []).filter(f => f.user_id === FERLAGE_ID)
  for (let i = 0; i < suyas.length; i += 100) {
    const lote = suyas.slice(i, i + 100)
    const { data, error } = await supabase.from('reviews').select('id, body_pt').in('id', lote.map(f => f.id))
    if (error) return
    const pt = new Map((data as { id: string; body_pt: string | null }[]).map(d => [d.id, d.body_pt]))
    for (const f of lote) f.body_pt = pt.get(f.id) ?? null
  }
}
