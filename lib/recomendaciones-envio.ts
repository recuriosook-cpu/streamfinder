// SERVER-ONLY — lee y escribe los envíos de recomendaciones con la service role.

import type { SupabaseClient } from '@supabase/supabase-js'
import { todasLasFilas } from './todas-las-filas'
import { deleteDeadTokens, sendExpoPushMessages, type ExpoMessage } from './expo-push'
import { normalizarIdioma, type Idioma } from './idioma'
import { envioApagado, faltaLaTabla } from './push-envios'

/**
 * El envío real de "Ferlage te recomienda ver" y "Reseña de Ferlage", por
 * tandas (supabase-recomendaciones-por-tandas-2026-12.sql).
 *
 * El panel guarda la lista entera de aparatos y la empieza a mandar después de
 * contestar. Cada lote se reserva antes de mandarse, así nadie recibe dos. Si
 * la invocación se corta, pg_cron llama a `/api/cron/recomendaciones`, que
 * sigue con los pendientes.
 *
 * `push_recomendacion_destinos` dice a quién le salió cada envío: es lo que
 * cuenta para el tope semanal (`recomendacionesPorPersona`).
 *
 * El aviso de una noticia (`lib/noticias-aviso.ts`) sale por acá mismo, con
 * tipo 'noticia': no cuenta para ese tope.
 */

/** Lo máximo que acepta Expo por pedido. */
const LOTE = 100
/** No empieza otro lote pasado esto (el máximo de las rutas que lo llaman es 300 s). */
const PRESUPUESTO_MS = 230 * 1000
/** El turno vence después de lo que puede durar una invocación. */
const TURNO_S = 330
/** Lo que no salió en esto ya no sale: una push atrasada horas molesta más de lo que suma. */
const VIDA_MS = 3 * 60 * 60 * 1000

export const FALTA_SQL = 'Falta correr supabase-recomendaciones-por-tandas-2026-12.sql.'

/** Guarda a quiénes va el envío. Devuelve cuántos aparatos son. */
export async function prepararRecomendacion(
  admin: SupabaseClient,
  envioId: number,
  ingles: { titulo: string; cuerpo: string },
  portugues: { titulo: string; cuerpo: string }
): Promise<number> {
  const enIngles = { p_envio: envioId, p_titulo_en: ingles.titulo, p_cuerpo_en: ingles.cuerpo }
  let { data, error } = await admin.rpc('recomendacion_preparar', {
    ...enIngles, p_titulo_pt: portugues.titulo, p_cuerpo_pt: portugues.cuerpo,
  })
  // Falta correr supabase-portugues-web-2026-12-28.sql: a los de portugués les va el inglés.
  if (error?.code === 'PGRST202') ({ data, error } = await admin.rpc('recomendacion_preparar', enIngles))
  if (error) throw new Error(error.code === 'PGRST202' ? FALTA_SQL : `recomendacion_preparar: ${error.message}`)
  return data as number
}

/** Manda los pendientes hasta terminar o quedarse sin tiempo. */
export async function seguirRecomendacion(
  admin: SupabaseClient,
  envioId: number
): Promise<{ envioId: number; terminada: boolean; lotes: number; saltada?: string }> {
  const inicio = Date.now()
  const { data: tomada, error } = await admin.rpc('recomendacion_tomar', { p_envio: envioId, p_segundos: TURNO_S })
  if (error) throw new Error(`recomendacion_tomar: ${error.message}`)
  const corrida = ((tomada ?? []) as {
    titulo_en: string; cuerpo_en: string; titulo_pt: string | null; cuerpo_pt: string | null; creada_en: string
  }[])[0]
  if (!corrida) return { envioId, terminada: false, lotes: 0, saltada: 'Ya terminó o la está mandando otra invocación.' }

  try {
    const { data: envio, error: envioError } = await admin
      .from('push_envios').select('tipo, titulo, cuerpo, url').eq('id', envioId).single()
    if (envioError) throw new Error(`push_envios: ${envioError.message}`)
    // `entityId` es el envío: la app lo devuelve en `push_abierta`.
    const data = { url: envio.url as string, type: envio.tipo as string, entityId: String(envioId) }
    const vencida = Date.now() - Date.parse(corrida.creada_en) > VIDA_MS
    const esNoticia = envio.tipo === 'noticia'

    for (let lotes = 0; ; lotes++) {
      if (!vencida && Date.now() - inicio > PRESUPUESTO_MS) return { envioId, terminada: false, lotes }

      let lote: { push_token: string; idioma: string | null }[] = []
      // Una noticia que se borró o volvió a borrador no se sigue avisando.
      const cortada = esNoticia && !vencida && !(await noticiaVisible(admin, envioId))
      if (!vencida && !cortada) {
        const { data: filas, error: e } = await admin.rpc('recomendacion_reservar', { p_envio: envioId, p_cuantos: LOTE })
        if (e) throw new Error(`recomendacion_reservar: ${e.message}`)
        lote = filas ?? []
      }
      if (lote.length === 0) {
        const { error: e } = await admin.rpc('recomendacion_cerrar', { p_envio: envioId })
        if (e) throw new Error(`recomendacion_cerrar: ${e.message}`)
        return { envioId, terminada: true, lotes, ...(vencida || cortada ? { saltada: 'Se cerró con lo que llegó a mandar.' } : {}) }
      }

      const textos: Record<Idioma, { title: string; body: string }> = {
        es: { title: envio.titulo, body: envio.cuerpo },
        en: { title: corrida.titulo_en, body: corrida.cuerpo_en },
        // Sin portugués, el inglés (también en los envíos que empezaron antes de que existiera).
        pt: { title: corrida.titulo_pt ?? corrida.titulo_en, body: corrida.cuerpo_pt ?? corrida.cuerpo_en },
      }
      const mensajes: ExpoMessage[] = lote.map(({ push_token, idioma }) =>
        ({ token: push_token, ...textos[normalizarIdioma(idioma)], data }))
      const resultado = await sendExpoPushMessages(mensajes)
      const borrados = await deleteDeadTokens(admin, resultado.muertos)
      const tickets = new Map(resultado.aceptados.map(t => [t.token, t.id]))
      const { error: e } = await admin.rpc('recomendacion_guardar', {
        p_envio: envioId,
        p_borrados: borrados,
        p_filas: lote.map(({ push_token }) => ({
          push_token,
          resultado: tickets.has(push_token) ? 'ok' : 'fallo',
          ticket: tickets.get(push_token) ?? null,
        })),
      })
      if (e) throw new Error(`recomendacion_guardar: ${e.message}`)
    }
  } finally {
    // Se suelta el turno: la próxima llamada sigue sin esperar a que venza.
    await admin.from('push_recomendacion_corridas').update({ ocupada_hasta: null }).eq('envio_id', envioId)
  }
}

async function noticiaVisible(admin: SupabaseClient, envioId: number): Promise<boolean> {
  const { data, error } = await admin
    .from('push_envios').select('noticias(estado)').eq('id', envioId).single()
  if (error) throw new Error(`push_envios: ${error.message}`)
  return (data as unknown as { noticias: { estado: string } | null }).noticias?.estado === 'publicada'
}

/** Lo que llama el cron: sigue los envíos que quedaron abiertos, del más viejo al más nuevo. */
export async function seguirPendientes(admin: SupabaseClient) {
  const { data, error } = await admin
    .from('push_recomendacion_corridas')
    .select('envio_id')
    .is('terminada_en', null)
    .order('envio_id')
    .limit(1)
  if (error) throw new Error(`push_recomendacion_corridas: ${error.message}`)
  const envioId = (data ?? [])[0]?.envio_id as number | undefined
  return envioId ? seguirRecomendacion(admin, envioId) : null
}

/**
 * Cuántas recomendaciones le salieron a cada uno desde `desde`.
 *
 * De los envíos por tandas se sabe a quién le salieron. De los anteriores no:
 * se cuentan para todos los que estaban registrados y no las tienen apagadas.
 */
export async function recomendacionesPorPersona(
  admin: SupabaseClient,
  perfiles: { id: string; notification_preferences: unknown }[],
  desde: string
): Promise<Map<string, number>> {
  const cuenta = new Map<string, number>()
  const ids = perfiles.map(p => p.id)

  const { data: envios, error } = await admin
    .from('push_envios')
    .select('id, creado_en')
    .eq('tipo', 'recomendacion')
    .eq('prueba', false)
    .gte('creado_en', desde)
    .limit(1000)
  if (error) throw new Error(`push_envios: ${error.message}`)
  const filas = (envios ?? []) as { id: number; creado_en: string }[]
  if (filas.length === 0) return cuenta

  const { data: corridas, error: corridasError } = await admin
    .from('push_recomendacion_corridas')
    .select('envio_id')
    .in('envio_id', filas.map(f => f.id))
  if (corridasError && !faltaLaTabla(corridasError)) {
    throw new Error(`push_recomendacion_corridas: ${corridasError.message}`)
  }
  const porTandas = new Set(((corridas ?? []) as { envio_id: number }[]).map(c => c.envio_id))

  const viejos = filas.filter(f => !porTandas.has(f.id)).map(f => Date.parse(f.creado_en))
  if (viejos.length > 0) {
    const altaDe = new Map<string, number>()
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error: e } = await admin
        .from('usuarios_alta')
        .select('id, created_at')
        .in('id', ids.slice(i, i + 200))
      if (e) throw new Error(`usuarios_alta: ${e.message}`)
      for (const r of (data ?? []) as { id: string; created_at: string }[]) altaDe.set(r.id, Date.parse(r.created_at))
    }
    for (const p of perfiles) {
      if (envioApagado(p.notification_preferences, 'recomendacion')) continue
      cuenta.set(p.id, viejos.filter(t => t >= (altaDe.get(p.id) ?? 0)).length)
    }
  }

  if (porTandas.size > 0) {
    for (let i = 0; i < ids.length; i += 100) {
      const destinos = await todasLasFilas<{ user_id: string; envio_id: number }>((d, h) =>
        admin.from('push_recomendacion_destinos').select('user_id, envio_id')
          .in('envio_id', [...porTandas]).in('user_id', ids.slice(i, i + 100)).eq('resultado', 'ok')
          .order('envio_id').order('push_token').range(d, h))
      // Con dos aparatos hay dos filas, pero es una sola recomendación.
      const vistas = new Set<string>()
      for (const r of destinos) {
        const k = `${r.user_id}:${r.envio_id}`
        if (vistas.has(k)) continue
        vistas.add(k)
        cuenta.set(r.user_id, (cuenta.get(r.user_id) ?? 0) + 1)
      }
    }
  }
  return cuenta
}
