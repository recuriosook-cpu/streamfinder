// SERVER-ONLY — usa la service role.

import type { SupabaseClient } from '@supabase/supabase-js'
import { AVISOS_ENCENDIDOS, diaArgentina, type AvisoNoticia, type ResultadoAviso } from '@/lib/noticias'
import { COLUMNAS_FILA, aperturas, type FilaEnvio } from '@/lib/push-envios'

/**
 * El aviso al celular de una noticia. A quién va, y que sea uno por día y una
 * sola vez, lo decide `noticia_avisar` (supabase-noticias-avisos-2026-12-30.sql).
 */

const TITULO = 'Noticias en Glynbox'

/** Prepara el aviso y devuelve el envío para mandarlo con `seguirRecomendacion`. `null` si no corresponde. */
export async function avisarNoticia(admin: SupabaseClient, noticiaId: string): Promise<number | null> {
  if (!AVISOS_ENCENDIDOS) {
    const { error } = await admin.from('noticias').update({ aviso: 'apagado' }).eq('id', noticiaId).is('aviso', null)
    if (error) throw new Error(`noticias: ${error.message}`)
    return null
  }
  const { data, error } = await admin.rpc('noticia_avisar', { p_noticia: noticiaId, p_titulo: TITULO })
  if (error) throw new Error(`noticia_avisar: ${error.message}`)
  return (data as { envio?: number }).envio ?? null
}

/** Para el panel: cómo le fue al aviso. */
export async function avisoDe(admin: SupabaseClient, noticiaId: string, resultado: ResultadoAviso): Promise<AvisoNoticia> {
  const vacio = { resultado, destinatarios: 0, enviados: null, abiertas: 0 }
  if (resultado !== 'enviado') return vacio
  const { data, error } = await admin.from('push_envios').select(COLUMNAS_FILA)
    .eq('tipo', 'noticia').eq('prueba', false).eq('noticia_id', noticiaId).maybeSingle()
  if (error) throw new Error(`push_envios: ${error.message}`)
  if (!data) return vacio
  const fila = data as unknown as FilaEnvio
  const abiertas = await aperturas(admin, 'noticia', [fila])
  return { resultado, destinatarios: fila.destinatarios, enviados: fila.enviados, abiertas: abiertas.get(fila.id) ?? 0 }
}

/** La última recomendación (o reseña) que se mandó hoy, para avisar antes de mandar otra push el mismo día. */
export async function recomendacionDeHoy(admin: SupabaseClient): Promise<{ cuerpo: string; creadoEn: string } | null> {
  const { data, error } = await admin.from('push_envios').select('cuerpo, creado_en')
    .eq('tipo', 'recomendacion').eq('prueba', false)
    .gte('creado_en', new Date(`${diaArgentina(Date.now())}T00:00:00-03:00`).toISOString())
    .order('creado_en', { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error(`push_envios: ${error.message}`)
  return data ? { cuerpo: data.cuerpo as string, creadoEn: data.creado_en as string } : null
}
