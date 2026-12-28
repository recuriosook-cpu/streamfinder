// SERVER-ONLY — escribe `notifications` y manda push con la service role.

import type { SupabaseClient } from '@supabase/supabase-js'
import { todasLasFilas } from './todas-las-filas'
import { buildNotificationContent, type NotificationRow } from './notification-content'
import { idiomasDe } from './idioma'
import { sendPushToUser } from './send-push-notification'

/**
 * El aviso del domingo a la tarde: a cada autor, su reseña más leída de los
 * últimos 7 días, si la leyeron más de 20 personas distintas
 * (`lecturas_de_la_semana`, supabase-resenas-lecturas-2026-12.sql).
 *
 * Quien apagó "Lecturas y reseña destacada" no lo recibe: la base descarta la
 * fila al insertarla. A los demás les queda en la bandeja, y la push sale sólo
 * si en los últimos 7 días recibieron menos de TOPE_SEMANAL.
 *
 * Qué cuenta para el tope: las automáticas (`push_enviado_en`: estrenos,
 * famosos, disponibilidad y ésta), el resumen de los viernes y las
 * recomendaciones de Ferlage, que le llegan a todos. Los me gusta, comentarios
 * y seguidores no: los provoca otra persona. Como ésta deja `push_enviado_en`,
 * también cuenta para el tope de `lib/avisos-push.ts`.
 */

export const LECTURAS_MINIMO = 20
export const TOPE_SEMANAL = 3
const DIA_MS = 24 * 60 * 60 * 1000

interface MasLeida { user_id: string; review_id: string; title: string; personas: number }

export interface ResultadoLecturas { autores: number; avisados: number; pushes: number; porTope: number }

async function pushesDeLaSemana(admin: SupabaseClient, usuarios: string[]): Promise<Map<string, number>> {
  const desde = new Date(Date.now() - 7 * DIA_MS).toISOString()
  const { count, error } = await admin
    .from('push_envios')
    .select('id', { count: 'exact', head: true })
    .eq('tipo', 'recomendacion').eq('prueba', false).gte('creado_en', desde)
  if (error) throw new Error(`push_envios: ${error.message}`)

  const cuenta = new Map<string, number>(usuarios.map(u => [u, count ?? 0]))
  for (let i = 0; i < usuarios.length; i += 100) {
    const tanda = usuarios.slice(i, i + 100)
    const [auto, semanal] = await Promise.all([
      todasLasFilas<{ user_id: string }>((d, h) => admin.from('notifications').select('user_id')
        .in('user_id', tanda).gte('push_enviado_en', desde).order('id').range(d, h)),
      todasLasFilas<{ user_id: string }>((d, h) => admin.from('push_semanal_enviados').select('user_id')
        .in('user_id', tanda).gte('creado_en', desde).order('id').range(d, h)),
    ])
    for (const f of [...auto, ...semanal]) cuenta.set(f.user_id, (cuenta.get(f.user_id) ?? 0) + 1)
  }
  return cuenta
}

export async function avisarMasLeidas(admin: SupabaseClient): Promise<ResultadoLecturas> {
  const resultado: ResultadoLecturas = { autores: 0, avisados: 0, pushes: 0, porTope: 0 }

  // Una fila por autor.
  const todas = await todasLasFilas<MasLeida>((d, h) =>
    admin.rpc('lecturas_de_la_semana', { p_minimo: LECTURAS_MINIMO }).order('user_id').range(d, h))
  resultado.autores = todas.length
  if (todas.length === 0) return resultado

  // Si el cron corre dos veces, nadie recibe dos.
  const previas = await todasLasFilas<{ user_id: string }>((d, h) =>
    admin.from('notifications').select('user_id').eq('type', 'resena_leida')
      .gte('created_at', new Date(Date.now() - 6 * DIA_MS).toISOString()).order('id').range(d, h))
  const yaAvisados = new Set(previas.map(p => p.user_id))
  const nuevas = todas.filter(t => !yaAvisados.has(t.user_id))
  if (nuevas.length === 0) return resultado

  // `sin_push`: el webhook la deja pasar, la push la decide este módulo.
  // De a 500: lo que devuelve el insert también se corta en 1.000 filas.
  const insertadas: (NotificationRow & { id: string; user_id: string })[] = []
  for (let i = 0; i < nuevas.length; i += 500) {
    const { data: filas, error: errInsert } = await admin
      .from('notifications')
      .insert(nuevas.slice(i, i + 500).map(n => ({
        user_id: n.user_id, type: 'resena_leida', review_id: n.review_id, review_title: n.title,
        datos: { lecturas: n.personas }, sin_push: true, read: false,
      })))
      .select('id, user_id, type, review_id, review_title, datos')
    if (errInsert) throw new Error(`notifications insert: ${errInsert.message}`)
    insertadas.push(...((filas ?? []) as (NotificationRow & { id: string; user_id: string })[]))
  }
  resultado.avisados = insertadas.length

  const usuarios = insertadas.map(f => f.user_id)
  if (usuarios.length === 0) return resultado
  const [recientes, idiomas] = await Promise.all([pushesDeLaSemana(admin, usuarios), idiomasDe(admin, usuarios)])

  for (const fila of insertadas) {
    if ((recientes.get(fila.user_id) ?? 0) >= TOPE_SEMANAL) { resultado.porTope++; continue }
    const texto = await buildNotificationContent(admin, 'resena_leida', fila, idiomas.get(fila.user_id) ?? 'es')
    if (!texto) continue
    // Se marca antes de mandar: si dos corridas se cruzan, el tope ya cuenta.
    const { error: errMarca } = await admin
      .from('notifications').update({ push_enviado_en: new Date().toISOString() }).eq('id', fila.id)
    if (errMarca) { console.error('[lecturas] no se pudo marcar la push:', errMarca.message); continue }
    await sendPushToUser(
      fila.user_id,
      { title: texto.title, body: texto.body, url: texto.url, tag: 'resena_leida' },
      { type: 'resena_leida', entityId: fila.review_id ?? undefined }
    )
    resultado.pushes++
  }
  return resultado
}
