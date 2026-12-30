// SERVER-ONLY — lee y escribe `push_envios` con la service role.

import type { SupabaseClient } from '@supabase/supabase-js'
import { todasLasFilas } from './todas-las-filas'
import { deleteDeadTokens, getExpoReceipts, type ExpoTicketRef } from './expo-push'

/**
 * Lo que comparten los envíos masivos de push: "Ferlage te recomienda ver"
 * (`/api/admin/recomendaciones/notificar`), "Tu resumen semanal"
 * (`lib/resumen-semanal.ts`) y "Para esta noche", la del día 1
 * (`lib/push-dia1.ts`). Todos dejan una fila en `push_envios`, y el panel
 * revisa los recibos y cuenta las aperturas igual para todos.
 */

export type TipoEnvio = 'recomendacion' | 'semanal' | 'dia1' | 'wrapped' | 'noticia'

/**
 * Las claves de `profiles.notification_preferences` que apagan cada envío.
 * Una clave que falta cuenta como prendida, igual que en la app.
 */
export const PREFERENCIA_DE: Record<TipoEnvio, string> = {
  recomendacion: 'recomendaciones_ferlage',
  semanal: 'resumen_semanal',
  // Es una recomendación armada para la persona, como la semanal: la apaga el
  // mismo interruptor, que ya está en las versiones de la app que hay en la calle.
  dia1: 'resumen_semanal',
  // "Ya está tu resumen 2026" (lib/wrapped-aviso.ts): también es un resumen.
  wrapped: 'resumen_semanal',
  // El aviso de una noticia (lib/noticias-aviso.ts).
  noticia: 'noticias',
}

/** Antes de esto Expo puede no tener los recibos. Después de 24 h los borra. */
const RECIBOS_DESDE_MS = 15 * 60 * 1000
const RECIBOS_HASTA_MS = 24 * 60 * 60 * 1000

export interface FilaEnvio {
  id: number
  prueba: boolean
  cuerpo: string
  media_type: 'movie' | 'tv' | null
  tmdb_id: number | null
  creado_en: string
  destinatarios: number
  enviados: number | null
  fallidos: number | null
  tokens_borrados: number
  tickets: ExpoTicketRef[] | null
  recibos_revisados_en: string | null
}

export const COLUMNAS_FILA =
  'id, prueba, cuerpo, media_type, tmdb_id, creado_en, destinatarios, enviados, fallidos, tokens_borrados, tickets, recibos_revisados_en'

export function faltaLaTabla(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (error.code === '42P01' || error.code === 'PGRST205') return true
  const msg = (error.message ?? '').toLowerCase()
  return msg.includes('does not exist') || msg.includes('could not find the table')
}

/**
 * Los usuarios que apagaron un envío, para sacarlos antes de mandar.
 *
 * Se piden los apagados y no los prendidos porque la clave que falta vale
 * "prendida": son pocos y la consulta es exacta.
 */
export async function usuariosConEnvioApagado(
  admin: SupabaseClient,
  tipo: TipoEnvio
): Promise<Set<string>> {
  const apagados = new Set<string>()
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await admin
      .from('profiles')
      .select('id')
      .eq(`notification_preferences->>${PREFERENCIA_DE[tipo]}`, 'false')
      .order('id')
      .range(desde, desde + 999)
    if (error) throw new Error(error.message)
    for (const row of (data ?? []) as { id: string }[]) apagados.add(row.id)
    if (!data || data.length < 1000) break
  }
  return apagados
}

export function envioApagado(prefs: unknown, tipo: TipoEnvio): boolean {
  if (!prefs || typeof prefs !== 'object') return false
  return (prefs as Record<string, unknown>)[PREFERENCIA_DE[tipo]] === false
}

/**
 * Revisa los recibos de los envíos que ya los tienen listos. Nunca tira: si
 * Expo no contesta, se reintenta en la próxima carga del panel.
 */
export async function revisarRecibos(admin: SupabaseClient, filas: FilaEnvio[]): Promise<void> {
  const ahora = Date.now()
  for (const fila of filas) {
    if (fila.recibos_revisados_en || !fila.tickets) continue
    const edad = ahora - new Date(fila.creado_en).getTime()
    if (edad < RECIBOS_DESDE_MS) continue

    const recibos = edad < RECIBOS_HASTA_MS ? await getExpoReceipts(fila.tickets) : null
    // Pasadas las 24 h Expo ya no los tiene: se cierra con lo que había.
    if (!recibos && edad < RECIBOS_HASTA_MS) continue

    const borrados = recibos ? await deleteDeadTokens(admin, recibos.muertos) : 0
    const fallidosRecibo = recibos?.fallidos ?? 0
    const cambios = {
      enviados: Math.max(0, (fila.enviados ?? 0) - fallidosRecibo),
      fallidos: (fila.fallidos ?? 0) + fallidosRecibo,
      tokens_borrados: fila.tokens_borrados + borrados,
      recibos_revisados_en: new Date().toISOString(),
      // Los tokens ya no hacen falta: no se guardan más de lo necesario.
      tickets: null,
    }
    const { error } = await admin.from('push_envios').update(cambios).eq('id', fila.id)
    if (error) {
      console.error('[push-envios] no se pudo guardar la revisión de recibos:', error.message)
      continue
    }
    Object.assign(fila, cambios)
  }
}

/**
 * Revisa los recibos de todos los envíos que los tengan pendientes, de
 * cualquier tipo. Antes sólo se revisaban al abrir la página de cada envío en
 * el panel, y un token de alguien que desinstaló seguía contando como app
 * instalada hasta que alguien la abría. La llama el cron de cada hora
 * (`/api/cron/push-dia1`). Nunca tira.
 */
export async function revisarRecibosPendientes(admin: SupabaseClient): Promise<number> {
  const listos = new Date(Date.now() - RECIBOS_DESDE_MS).toISOString()
  const { data, error } = await admin
    .from('push_envios')
    .select(COLUMNAS_FILA)
    .is('recibos_revisados_en', null)
    .not('tickets', 'is', null)
    .lt('creado_en', listos)
    .limit(50)
  if (error) {
    console.error('[push-envios] recibos pendientes:', error.message)
    return 0
  }
  const filas = (data ?? []) as FilaEnvio[]
  await revisarRecibos(admin, filas)
  return filas.filter((f) => f.recibos_revisados_en).length
}

/** Instalaciones distintas que abrieron cada envío de un tipo. */
export async function aperturas(
  admin: SupabaseClient,
  tipo: TipoEnvio,
  filas: FilaEnvio[]
): Promise<Map<number, number>> {
  const porEnvio = new Map<number, Set<string>>()
  if (filas.length === 0) return new Map()
  const desde = filas.reduce((min, f) => (f.creado_en < min ? f.creado_en : min), filas[0].creado_en)

  let abiertas: { anon_id: string; props: Record<string, unknown> | null }[]
  try {
    // Paginado: con `.limit(10000)` llegaban 1000 y los envíos nuevos contaban de menos.
    abiertas = await todasLasFilas((d, h) => admin
      .from('analytics_events')
      .select('anon_id, props')
      // `is_bot` también para que vaya por el índice parcial de humanos por
      // nombre: el que no filtraba bots se borró (supabase-eventos-limpieza-2026-10.sql).
      .eq('is_bot', false)
      .eq('name', 'push_abierta')
      .eq('props->>tipo', tipo)
      .gte('created_at', desde)
      .order('created_at')
      .order('id')
      .range(d, h))
  } catch (err) {
    console.error('[push-envios] aperturas:', (err as Error).message)
    return new Map()
  }
  for (const row of abiertas) {
    const envio = Number(row.props?.envio)
    if (!Number.isFinite(envio)) continue
    const set = porEnvio.get(envio) ?? new Set<string>()
    set.add(row.anon_id)
    porEnvio.set(envio, set)
  }
  return new Map([...porEnvio].map(([id, set]) => [id, set.size]))
}
