// SERVER-ONLY — lee y escribe con la service role.

import type { SupabaseClient } from '@supabase/supabase-js'
import { LATINO } from './tmdb-castellano'
import { todasLasFilas } from './todas-las-filas'
import type { Novedad } from './avisos-push'
import { PLATAFORMA_SIN_NOMBRE } from './notification-content'
import { enParalelo, tmdbConEstado, tmdbJson } from './cron-tmdb'
import { plataformasDe } from './resumen-semanal'

/**
 * "Ya está en Netflix": cuando algo del "Ver después" de alguien, o de un
 * famoso que sigue, aparece en una de sus plataformas (`favorite_platforms`)
 * en su país (`country`, y Argentina si no tiene).
 *
 * ── Cómo se sabe que "llegó" ───────────────────────────────────────────────
 *
 * TMDB sólo dice dónde está un título hoy, no desde cuándo. Así que se guarda
 * una foto por título y país (`disponibilidad`) y se compara con la anterior:
 * una plataforma que hoy está y antes no, llegó. La primera vez que se mira un
 * título en un país no hay con qué comparar: se guarda sin avisar.
 *
 * Cuenta suscripción, gratis y con anuncios; alquiler y compra no, igual que
 * el resumen semanal.
 *
 * ── En dos pasos ───────────────────────────────────────────────────────────
 *
 *   1. `revisarDisponibilidad`, una tanda por hora (`/api/cron/disponibilidad`):
 *      mira `TITULOS_POR_TANDA`, los que hace más que no se miran, y deja lo
 *      que llegó en `disponibilidad_pendientes`.
 *   2. `novedadesPendientes`, a las 9 (`/api/cron/daily-notifications`): lo
 *      junta con las novedades de famosos para mandar una sola push con el
 *      tope de `lib/avisos-push.ts`.
 *
 * Hasta el 27/12/2026 era todo junto a las 9, con tope de 1.500 títulos: con
 * 13.000 en la lista, cada uno se miraba cada 14 días. Qué títulos importan, a
 * quién y en qué país lo resuelve la base (`disponibilidad_intereses`, en
 * supabase-estrenos-2026-12.sql), sin bajar "Ver después" entero.
 *
 * Un pedido por título (`/watch/providers` trae todos los países juntos).
 *
 * ── Una vez por persona y título ───────────────────────────────────────────
 *
 * `avisos_disponibilidad` guarda a quién se le avisó de qué, aunque después
 * aparezca en otra plataforma. El resumen semanal tampoco repite esos títulos.
 */

/** 24 tandas por día: alcanza para 16.800 títulos diarios. */
const TITULOS_POR_TANDA = 700

type MediaType = 'movie' | 'tv'

export interface ResumenDisponibilidad {
  titulos: number
  sinRespuesta: number
  sembrados: number
  llegadas: number
}

type Proveedor = { provider_id: number; provider_name?: string }
type PorPais = Record<string, { flatrate?: Proveedor[]; free?: Proveedor[]; ads?: Proveedor[] }>

/** id → nombre, de lo que está incluido en ese país. */
function proveedoresDe(pais: PorPais[string] | undefined): Map<number, string> {
  const mapa = new Map<number, string>()
  for (const p of [...(pais?.flatrate ?? []), ...(pais?.free ?? []), ...(pais?.ads ?? [])]) {
    if (!mapa.has(p.provider_id)) mapa.set(p.provider_id, p.provider_name ?? '')
  }
  return mapa
}

interface PorMirar { tipo: MediaType; id: number; fotos: Record<string, number[] | null> }

interface Interesado {
  media_type: MediaType; media_id: number; user_id: string; pais: string
  favorite_platforms: string[] | null; motivo: 'watchlist' | 'famoso'
  persona: string | null; rol: 'cast' | 'crew' | null
  titulo_es: string | null; titulo_en: string | null
}

const clave = (t: string, id: number) => `${t}:${id}`

export async function revisarDisponibilidad(admin: SupabaseClient, limite = TITULOS_POR_TANDA): Promise<ResumenDisponibilidad> {
  const resumen: ResumenDisponibilidad = { titulos: 0, sinRespuesta: 0, sembrados: 0, llegadas: 0 }

  const { data, error } = await admin.rpc('disponibilidad_por_mirar', { p_limite: limite })
  if (error) throw new Error(`disponibilidad_por_mirar: ${error.message}`)
  const aMirar = (data ?? []) as PorMirar[]
  resumen.titulos = aMirar.length
  if (aMirar.length === 0) return resumen

  const ahora = new Date().toISOString()
  const fotos: { media_type: MediaType; media_id: number; pais: string; proveedores: number[]; revisado_en: string }[] = []
  /** Por título y país, lo que llegó: id de proveedor → nombre de TMDB. */
  const llegaron = new Map<string, { tipo: MediaType; id: number; porPais: Map<string, Map<number, string>> }>()

  await enParalelo(aMirar, 6, async t => {
    const { json, estado } = await tmdbConEstado<{ results?: PorPais }>(`/${t.tipo}/${t.id}/watch/providers`)
    // Un título que TMDB borró (404) se anota sin plataformas: si no, quedaría
    // siempre primero en la cola, ocupando lugar en todas las tandas.
    if (!json && estado !== 404) { resumen.sinRespuesta++; return }
    for (const [pais, antes] of Object.entries(t.fotos)) {
      const hoy = proveedoresDe(json?.results?.[pais])
      fotos.push({ media_type: t.tipo, media_id: t.id, pais, proveedores: [...hoy.keys()].sort((a, b) => a - b), revisado_en: ahora })
      if (!antes) { resumen.sembrados++; continue }
      const nuevos = new Map([...hoy].filter(([id]) => !antes.includes(id)))
      if (nuevos.size === 0) continue
      const k = clave(t.tipo, t.id)
      const x = llegaron.get(k) ?? { tipo: t.tipo, id: t.id, porPais: new Map() }
      x.porPais.set(pais, nuevos)
      llegaron.set(k, x)
    }
  })

  if (llegaron.size > 0) resumen.llegadas = await dejarPendientes(admin, llegaron)

  // La foto, al final: si algo de arriba falla, la próxima tanda vuelve a
  // encontrar las mismas llegadas.
  for (let i = 0; i < fotos.length; i += 500) {
    const { error: e } = await admin.from('disponibilidad').upsert(fotos.slice(i, i + 500), { onConflict: 'media_type,media_id,pais' })
    if (e) throw new Error(`disponibilidad: ${e.message}`)
  }
  return resumen
}

async function dejarPendientes(
  admin: SupabaseClient,
  llegaron: Map<string, { tipo: MediaType; id: number; porPais: Map<string, Map<number, string>> }>,
): Promise<number> {
  const { data, error } = await admin.rpc('disponibilidad_interesados', {
    p_titulos: [...llegaron.values()].map(l => ({ tipo: l.tipo, id: l.id })),
  })
  if (error) throw new Error(`disponibilidad_interesados: ${error.message}`)
  const filas = (data ?? []) as Interesado[]

  const nombres = new Map<string, { es: string | null; en: string | null }>()
  const elegidos = new Map<string, { i: Interesado; proveedor: number; plataforma: string }>()
  for (const i of filas) {
    const k = clave(i.media_type, i.media_id)
    const n = nombres.get(k) ?? { es: null, en: null }
    // El nombre de los créditos del famoso gana: viene en los dos idiomas.
    n.es = i.motivo === 'famoso' ? i.titulo_es ?? n.es : n.es ?? i.titulo_es
    n.en ??= i.titulo_en
    nombres.set(k, n)

    // Una vez por persona y título: si lo tiene guardado y además es de un
    // famoso que sigue, cuenta como "Ver después", que es más suyo.
    const previo = elegidos.get(`${i.user_id}|${k}`)
    if (previo && !(previo.i.motivo === 'famoso' && i.motivo === 'watchlist')) continue
    const nuevos = llegaron.get(k)?.porPais.get(i.pais)
    if (!nuevos) continue
    const suyas = plataformasDe(i.favorite_platforms)
    const proveedor = [...nuevos.keys()].find(id => suyas.has(id))
    if (proveedor === undefined) continue
    // Una plataforma de fuera de la lista conocida: el nombre lo da TMDB.
    const plataforma = suyas.get(proveedor) || nuevos.get(proveedor) || PLATAFORMA_SIN_NOMBRE
    elegidos.set(`${i.user_id}|${k}`, { i, proveedor, plataforma })
  }
  if (elegidos.size === 0) return 0

  // Los nombres que faltan. Pocos: sólo los de lo que se va a avisar.
  const titulos = [...new Map([...elegidos.values()].map(e => [clave(e.i.media_type, e.i.media_id), e.i])).entries()]
  await enParalelo(titulos, 6, async ([k, i]) => {
    const n = nombres.get(k)!
    const ruta = `/${i.media_type}/${i.media_id}`
    const [es, en] = await Promise.all([
      n.es ? null : tmdbJson<{ title?: string; name?: string }>(ruta, { language: LATINO }),
      n.en ? null : tmdbJson<{ title?: string; name?: string }>(ruta, { language: 'en-US' }),
    ])
    n.es ??= (es?.title ?? es?.name)?.trim() || null
    n.en ??= (en?.title ?? en?.name)?.trim() || null
  })

  const pendientes = []
  const avisos = []
  for (const { i, proveedor, plataforma } of elegidos.values()) {
    const n = nombres.get(clave(i.media_type, i.media_id))!
    const tituloEs = n.es ?? n.en
    if (!tituloEs) continue
    const novedad: Novedad = {
      userId: i.user_id,
      type: i.motivo === 'watchlist' ? 'watchlist_disponible' : 'famoso_disponible',
      entityId: String(i.media_id),
      entityType: i.media_type,
      entityTitle: `Ya está en ${plataforma}: ${tituloEs}`,
      datos: { persona: i.persona ?? undefined, rol: i.rol ?? undefined, titulo_es: tituloEs, titulo_en: n.en, plataforma },
    }
    pendientes.push({ user_id: i.user_id, media_type: i.media_type, media_id: i.media_id, novedad })
    avisos.push({ user_id: i.user_id, media_type: i.media_type, media_id: i.media_id, proveedor, motivo: i.motivo })
  }

  // Primero el pendiente y después la marca de avisado, que lo saca de la cola:
  // al revés, un corte en el medio perdería el aviso.
  for (const [tabla, filasTabla] of [['disponibilidad_pendientes', pendientes], ['avisos_disponibilidad', avisos]] as const) {
    for (let i = 0; i < filasTabla.length; i += 500) {
      const { error: e } = await admin.from(tabla).upsert(filasTabla.slice(i, i + 500), {
        onConflict: 'user_id,media_type,media_id', ignoreDuplicates: true,
      })
      if (e) throw new Error(`${tabla}: ${e.message}`)
    }
  }
  return pendientes.length
}

/**
 * Lo que llegó desde el último aviso. `listo()` lo borra: se llama recién
 * cuando las novedades ya están en la bandeja. Si no se llega a borrar, al día
 * siguiente `insertarYAvisar` las descarta por repetidas.
 */
export async function novedadesPendientes(admin: SupabaseClient): Promise<{ novedades: Novedad[]; listo: () => Promise<void> }> {
  type Fila = { user_id: string; media_type: MediaType; media_id: number; novedad: Novedad; creada_en: string }
  const filas: Fila[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await admin.from('disponibilidad_pendientes')
      .select('user_id, media_type, media_id, novedad, creada_en')
      .order('user_id').order('media_type').order('media_id')
      .range(desde, desde + 999)
    if (error) throw new Error(`disponibilidad_pendientes: ${error.message}`)
    filas.push(...((data ?? []) as Fila[]))
    if (!data || data.length < 1000) break
  }
  if (filas.length === 0) return { novedades: [], listo: async () => {} }

  // Lo que marcó como visto mientras esperaba no se avisa.
  const vistos = new Set<string>()
  for (let i = 0; i < filas.length; i += 100) {
    const tanda = filas.slice(i, i + 100)
    // Hasta 100 personas × 100 títulos: también puede pasar de 1.000.
    const filasVistas = await todasLasFilas<{ user_id: string; media_type: string; media_id: number }>((d, h) =>
      admin.from('watched').select('user_id, media_type, media_id')
        .in('user_id', [...new Set(tanda.map(f => f.user_id))])
        .in('media_id', [...new Set(tanda.map(f => f.media_id))])
        .order('id').range(d, h))
    for (const v of filasVistas) vistos.add(`${v.user_id}|${clave(v.media_type, v.media_id)}`)
  }

  const hasta = filas.reduce((max, f) => (f.creada_en > max ? f.creada_en : max), '')
  return {
    novedades: filas.filter(f => !vistos.has(`${f.user_id}|${clave(f.media_type, f.media_id)}`)).map(f => f.novedad),
    listo: async () => {
      const { error } = await admin.from('disponibilidad_pendientes').delete().lte('creada_en', hasta)
      if (error) console.error('[disponibilidad] no se borraron los pendientes:', error.message)
    },
  }
}
