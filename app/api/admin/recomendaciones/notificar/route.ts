import { NextResponse, after, type NextRequest } from 'next/server'
import { fetchTmdb } from '@/lib/tmdb-castellano'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireAdminClient } from '@/lib/service-role'
import { deleteDeadTokens, sendExpoPushMessages, type ExpoMessage } from '@/lib/expo-push'
import { idiomaTmdb, idiomasDe, type Idioma } from '@/lib/idioma'
import { FERLAGE_ID } from '@/lib/ferlage'
import { FALTA_SQL, prepararRecomendacion, seguirRecomendacion } from '@/lib/recomendaciones-envio'
import {
  COLUMNAS_FILA,
  aperturas,
  faltaLaTabla,
  revisarRecibos,
  usuariosConEnvioApagado,
  type FilaEnvio,
} from '@/lib/push-envios'

/**
 * /api/admin/recomendaciones/notificar — "Ferlage te recomienda ver".
 *
 *   GET                                  cuántos aparatos, cuántos envíos van
 *                                        esta semana y el historial
 *   POST { recomendacionId, prueba,      manda una recomendación
 *          forzar }
 *   POST { tipo: 'resena', resenaId,     manda una reseña de Ferlageok con
 *          titulo, texto, tituloEn?,     título y texto escritos en el panel
 *          textoEn?, tituloPt?,
 *          textoPt?, prueba, forzar }
 *
 * ── "Reseña de Ferlage" ────────────────────────────────────────────────────
 *
 * El segundo tipo de envío: una reseña de @Ferlageok con título y texto
 * propios, en castellano y (opcionales) en inglés y en portugués; quien tiene la
 * app en inglés recibe ésos, o los de castellano si no se escribieron, y quien
 * la tiene en portugués recibe los de portugués, o los de inglés. Al tocarla abre la
 * ficha. En `push_envios` va con `tipo = 'recomendacion'` y
 * `recomendacion_id` NULL (el CHECK de la tabla no admite otro tipo, y así la
 * app, que no se toca, la abre y la cuenta en `push_abierta` igual): comparte
 * el límite semanal, el historial y las aperturas. El historial la distingue
 * porque su título no es "Ferlage te recomienda ver".
 *
 * Cada aparato la recibe en el idioma de su dueño (`profiles.idioma`, ver
 * `lib/idioma.ts`): el título y el nombre de la película o serie. El historial
 * del panel muestra el de castellano.
 *
 * Un envío va a todos los tokens de `user_devices`: los de la app con el
 * permiso de notificaciones aceptado, menos los de quien apagó "Recomendaciones
 * de Ferlage" en los ajustes de la app. Con `prueba: true` va sólo a los
 * aparatos de quien está logueado en el panel (Ferlageok), y no cuenta para el
 * límite.
 *
 * ── El límite ──────────────────────────────────────────────────────────────
 *
 * Tres envíos reales en los últimos 7 días, corridos y no por semana de
 * calendario: con semana de calendario se podrían mandar tres el domingo y
 * tres el lunes. Es un aviso, no un tope: pasado el límite, el panel pide
 * confirmarlo y manda `forzar: true`, que saltea los dos controles de acá.
 * Sin `forzar`, la fila se inserta ANTES de mandar y se vuelve a contar, así
 * dos clics seguidos no pasan los dos.
 *
 * ── Por tandas ─────────────────────────────────────────────────────────────
 *
 * El envío real contesta apenas queda guardada la lista de destinatarios y se
 * manda después, de a 100 (`lib/recomendaciones-envio.ts`). Si se corta, lo
 * sigue `/api/cron/recomendaciones`. La prueba sale en el momento.
 *
 * ── Los fallos y los tokens muertos ────────────────────────────────────────
 *
 * Al mandar, Expo devuelve un ticket por token. Que llegó lo dice el recibo,
 * minutos después, y ahí suele aparecer `DeviceNotRegistered` (desinstaló).
 * El GET revisa los recibos de los envíos de más de 15 minutos que no se
 * revisaron, borra esos tokens de `user_devices` y suma los fallos.
 *
 * ── Las aperturas ──────────────────────────────────────────────────────────
 *
 * La app manda `push_abierta` con `tipo` y `envio` al tocar la notificación
 * (desde la versión que trae el evento: las anteriores la abren igual pero no
 * lo cuentan). El historial cuenta instalaciones distintas por envío.
 */

export const runtime = 'nodejs'
// El envío real sigue después de contestar (`after`), con este mismo máximo.
export const maxDuration = 300

const TITULO = 'Ferlage te recomienda ver'
const TITULO_POR_IDIOMA: Record<Idioma, string> = {
  es: TITULO,
  en: 'Ferlage recommends',
  pt: 'Ferlage recomenda',
}
const LIMITE_SEMANAL = 3
const SEMANA_MS = 7 * 24 * 60 * 60 * 1000

const HISTORIAL = 30

/** Mismo criterio de admin que el resto de `/api/admin`. */
async function requireAdmin() {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll() },
        setAll(cs) { cs.forEach(({ name, value, options }) => { try { cookieStore.set(name, value, options) } catch { /**/ } }) },
      },
    }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase
    .from('profiles')
    .select('username')
    .eq('id', user.id)
    .single()
  return profile?.username === 'Ferlageok' ? user : null
}

// ── Tipos ──────────────────────────────────────────────────────────────────

export interface EnvioPush {
  id: number
  prueba: boolean
  /** 'resena' = "Reseña de Ferlage"; 'recomendacion' = "Ferlage te recomienda ver". */
  clase: 'recomendacion' | 'resena'
  titulo: string
  cuerpo: string
  mediaType: 'movie' | 'tv'
  tmdbId: number
  creadoEn: string
  destinatarios: number
  /** Aceptados por Expo, menos los que el recibo dio por fallidos. */
  enviados: number | null
  fallidos: number | null
  tokensBorrados: number
  /** Instalaciones que la abrieron. Sólo cuentan las versiones de la app con el evento. */
  abiertas: number
  /** Todavía no se revisaron los recibos: los fallos pueden subir. */
  recibosPendientes: boolean
}

export interface NotificarEstado {
  /** `false` si falta correr `supabase-push-envios-2026-10.sql`. */
  disponible: boolean
  /** Tokens en `user_devices` de quien no apagó el envío: a cuántos aparatos llegaría. */
  aparatos: number
  /** Los de quien está en el panel, para la prueba. */
  aparatosPrueba: number
  limite: number
  usadosSemana: number
  /** Cuándo se libera el próximo envío, si ya se usaron los tres. */
  proximoLibre: string | null
  historial: EnvioPush[]
  /** Las reseñas de Ferlageok, de la más nueva a la más vieja, para elegir una. */
  resenas: ResenaFerlage[]
}

export interface ResenaFerlage {
  id: string
  mediaType: 'movie' | 'tv'
  tmdbId: number
  title: string | null
  rating: number | null
  body: string
  creadaEn: string
}

const RESENAS = 60

async function resenasDeFerlage(admin: SupabaseClient): Promise<ResenaFerlage[]> {
  const { data, error } = await admin
    .from('reviews')
    .select('id, media_type, media_id, title, rating, body, created_at')
    .eq('user_id', FERLAGE_ID)
    .order('created_at', { ascending: false })
    .limit(RESENAS)
  if (error) {
    console.error('[notificar] reseñas:', error.message)
    return []
  }
  return (data ?? []).map(r => ({
    id: r.id as string,
    mediaType: r.media_type as 'movie' | 'tv',
    tmdbId: r.media_id as number,
    title: (r.title as string | null) ?? null,
    rating: (r.rating as number | null) ?? null,
    body: ((r.body as string | null) ?? '').slice(0, 280),
    creadaEn: r.created_at as string,
  }))
}

// ── Ayudas ─────────────────────────────────────────────────────────────────

/** Los envíos reales de los últimos 7 días, del más viejo al más nuevo. */
async function enviosDeLaSemana(admin: SupabaseClient) {
  return admin
    .from('push_envios')
    .select('id, creado_en')
    .eq('tipo', 'recomendacion')
    .eq('prueba', false)
    // `gt`: justo a los 7 días ya no cuenta, que es lo que dice `proximoLibre`.
    .gt('creado_en', new Date(Date.now() - SEMANA_MS).toISOString())
    .order('creado_en', { ascending: true })
}

function proximoLibre(semana: { creado_en: string }[]): string | null {
  if (semana.length < LIMITE_SEMANAL) return null
  // Se libera cuando el más viejo de los que cuentan cumple 7 días.
  const masViejo = semana[semana.length - LIMITE_SEMANAL]
  return new Date(new Date(masViejo.creado_en).getTime() + SEMANA_MS).toISOString()
}

/**
 * Los tokens a los que va un envío, sin repetir. Sin `userId` son todos menos
 * los de quien apagó "Recomendaciones de Ferlage"; con `userId` (la prueba),
 * los de esa persona, haya apagado o no.
 */
async function todosLosTokens(admin: SupabaseClient, userId?: string): Promise<{ token: string; userId: string }[]> {
  const apagados = userId ? new Set<string>() : await usuariosConEnvioApagado(admin, 'recomendacion')
  const tokens = new Map<string, string>()
  for (let desde = 0; ; desde += 1000) {
    let q = admin.from('user_devices').select('user_id, push_token').order('push_token').range(desde, desde + 999)
    if (userId) q = q.eq('user_id', userId)
    const { data, error } = await q
    if (error) throw new Error(error.message)
    for (const row of (data ?? []) as { user_id: string; push_token: string | null }[]) {
      if (row.push_token && !apagados.has(row.user_id)) tokens.set(row.push_token, row.user_id)
    }
    if (!data || data.length < 1000) break
  }
  return [...tokens].map(([token, userId]) => ({ token, userId }))
}

async function contarAparatos(admin: SupabaseClient, userId?: string): Promise<number> {
  try {
    return (await todosLosTokens(admin, userId)).length
  } catch {
    return 0
  }
}

/** El nombre como en la ficha, en el idioma pedido. */
async function nombreDe(mediaType: 'movie' | 'tv', tmdbId: number, idioma: Idioma = 'es'): Promise<string | null> {
  const key = process.env.NEXT_PUBLIC_TMDB_API_KEY
  if (!key) return null
  try {
    const res = await fetchTmdb(
      `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${key}&language=${idiomaTmdb(idioma)}`,
      { cache: 'no-store' }
    )
    if (!res.ok) return null
    const json = (await res.json()) as { title?: string; name?: string }
    return (mediaType === 'movie' ? json.title : json.name)?.trim() || null
  } catch {
    return null
  }
}

// ── GET ────────────────────────────────────────────────────────────────────

export async function GET() {
  const user = await requireAdmin()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const { admin, failure } = requireAdminClient('admin/recomendaciones/notificar')
  if (failure) return failure

  const [historialRes, semanaRes, aparatos, aparatosPrueba, resenas] = await Promise.all([
    admin
      .from('push_envios')
      .select(`${COLUMNAS_FILA}, titulo, recomendacion_id`)
      .eq('tipo', 'recomendacion')
      .order('creado_en', { ascending: false })
      .limit(HISTORIAL),
    enviosDeLaSemana(admin),
    contarAparatos(admin),
    contarAparatos(admin, user.id),
    resenasDeFerlage(admin),
  ])

  if (faltaLaTabla(historialRes.error)) {
    const vacio: NotificarEstado = {
      disponible: false, aparatos, aparatosPrueba, limite: LIMITE_SEMANAL,
      usadosSemana: 0, proximoLibre: null, historial: [], resenas,
    }
    return NextResponse.json(vacio)
  }
  if (historialRes.error) {
    return NextResponse.json({ message: historialRes.error.message }, { status: 500 })
  }

  const filas = (historialRes.data ?? []) as unknown as (FilaEnvio & { titulo: string; recomendacion_id: number | null })[]
  await revisarRecibos(admin, filas)
  const abiertas = await aperturas(admin, 'recomendacion', filas)
  const semana = (semanaRes.data ?? []) as { creado_en: string }[]

  const estado: NotificarEstado = {
    disponible: true,
    aparatos,
    aparatosPrueba,
    limite: LIMITE_SEMANAL,
    usadosSemana: semana.length,
    proximoLibre: proximoLibre(semana),
    resenas,
    historial: filas.map(f => ({
      id: f.id,
      prueba: f.prueba,
      clase: f.recomendacion_id == null && f.titulo !== TITULO ? 'resena' as const : 'recomendacion' as const,
      titulo: f.titulo,
      cuerpo: f.cuerpo,
      mediaType: f.media_type ?? 'movie',
      tmdbId: f.tmdb_id ?? 0,
      creadoEn: f.creado_en,
      destinatarios: f.destinatarios,
      enviados: f.enviados,
      fallidos: f.fallidos,
      tokensBorrados: f.tokens_borrados,
      abiertas: abiertas.get(f.id) ?? 0,
      recibosPendientes: !f.recibos_revisados_en && !!f.tickets,
    })),
  }
  return NextResponse.json(estado)
}

// ── POST ───────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const user = await requireAdmin()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const { admin, failure } = requireAdminClient('admin/recomendaciones/notificar')
  if (failure) return failure

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const prueba = body.prueba === true
  // Confirmado en el panel aunque ya se haya pasado el límite.
  const forzar = body.forzar === true
  const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

  let mediaType: 'movie' | 'tv'
  let tmdbId: number
  let recomendacionId: number | null = null
  let titulo: string
  let cuerpo: string
  /** Lo que recibe quien tiene la app en inglés; null = buscarlo en TMDB (recomendación). */
  let tituloEn: string | null = null
  let cuerpoEnFijo: string | null = null
  /** Lo mismo en portugués. */
  let tituloPt: string | null = null
  let cuerpoPtFijo: string | null = null

  if (body.tipo === 'resena') {
    const resenaId = texto(body.resenaId, 64)
    titulo = texto(body.titulo, 120)
    cuerpo = texto(body.texto, 300)
    if (!resenaId) return NextResponse.json({ message: 'Falta la reseña.' }, { status: 400 })
    if (!titulo || !cuerpo) return NextResponse.json({ message: 'Faltan el título o el texto.' }, { status: 400 })
    const { data: resena, error } = await admin
      .from('reviews')
      .select('id, media_type, media_id')
      .eq('id', resenaId)
      .eq('user_id', FERLAGE_ID)
      .maybeSingle()
    if (error) return NextResponse.json({ message: error.message }, { status: 500 })
    if (!resena) return NextResponse.json({ message: 'Esa reseña ya no existe o no es de @Ferlageok.' }, { status: 404 })
    mediaType = resena.media_type as 'movie' | 'tv'
    tmdbId = resena.media_id as number
    // Sin inglés escrito, va el de castellano.
    tituloEn = texto(body.tituloEn, 120) || titulo
    cuerpoEnFijo = texto(body.textoEn, 300) || cuerpo
    // Sin portugués escrito, va el de inglés. Título y texto juntos: nunca mezclados.
    const pt = { titulo: texto(body.tituloPt, 120), cuerpo: texto(body.textoPt, 300) }
    if (!pt.titulo !== !pt.cuerpo) {
      return NextResponse.json({ message: 'En portugués faltan el título o el texto: completá los dos o dejá los dos vacíos.' }, { status: 400 })
    }
    tituloPt = pt.titulo || tituloEn
    cuerpoPtFijo = pt.cuerpo || cuerpoEnFijo
  } else {
    const id = Number(body.recomendacionId)
    if (!Number.isInteger(id)) {
      return NextResponse.json({ message: 'Falta la recomendación.' }, { status: 400 })
    }
    const { data: rec, error: recError } = await admin
      .from('creator_recommendations')
      .select('id, media_type, tmdb_id')
      .eq('id', id)
      .maybeSingle()
    if (recError) return NextResponse.json({ message: recError.message }, { status: 500 })
    if (!rec) return NextResponse.json({ message: 'Esa recomendación ya no existe.' }, { status: 404 })
    recomendacionId = rec.id as number
    mediaType = rec.media_type as 'movie' | 'tv'
    tmdbId = rec.tmdb_id as number
    titulo = TITULO
    const nombre = await nombreDe(mediaType, tmdbId)
    if (!nombre) {
      return NextResponse.json({ message: 'No se pudo leer el nombre del título en TMDB. Probá de nuevo.' }, { status: 502 })
    }
    cuerpo = nombre
  }

  if (!prueba && !forzar) {
    const { data: semana, error } = await enviosDeLaSemana(admin)
    if (faltaLaTabla(error)) {
      return NextResponse.json({ message: 'Falta correr supabase-push-envios-2026-10.sql.' }, { status: 409 })
    }
    if ((semana ?? []).length >= LIMITE_SEMANAL) {
      return NextResponse.json({
        message: `Ya mandaste ${LIMITE_SEMANAL} esta semana.`,
        limiteSuperado: true,
        proximoLibre: proximoLibre(semana ?? []),
      }, { status: 429 })
    }
  }

  let tokens: { token: string; userId: string }[]
  try {
    tokens = await todosLosTokens(admin, prueba ? user.id : undefined)
  } catch (err) {
    return NextResponse.json({ message: (err as Error).message }, { status: 500 })
  }
  if (tokens.length === 0) {
    return NextResponse.json({
      message: prueba
        ? 'Tu usuario no tiene ningún aparato con notificaciones activadas.'
        : 'No hay aparatos con notificaciones activadas.',
    }, { status: 400 })
  }

  const url = `/${mediaType}/${tmdbId}`

  // La fila va antes del envío: reserva el lugar en el límite.
  const { data: fila, error: insertError } = await admin
    .from('push_envios')
    .insert({
      tipo: 'recomendacion',
      prueba,
      recomendacion_id: recomendacionId,
      media_type: mediaType,
      tmdb_id: tmdbId,
      titulo,
      cuerpo,
      url,
      destinatarios: tokens.length,
      enviado_por: user.id,
    })
    .select('id, creado_en')
    .single()
  if (faltaLaTabla(insertError)) {
    return NextResponse.json({ message: 'Falta correr supabase-push-envios-2026-10.sql.' }, { status: 409 })
  }
  if (insertError || !fila) {
    return NextResponse.json({ message: insertError?.message ?? 'No se pudo registrar el envío.' }, { status: 500 })
  }

  if (!prueba && !forzar) {
    // Segunda cuenta, ya con la fila adentro: si dos envíos entraron a la vez,
    // el que quedó cuarto se borra y no sale.
    const { data: semana } = await enviosDeLaSemana(admin)
    const puesto = (semana ?? []).findIndex(s => s.id === fila.id)
    if (puesto >= LIMITE_SEMANAL) {
      await admin.from('push_envios').delete().eq('id', fila.id)
      return NextResponse.json({
        message: `Ya mandaste ${LIMITE_SEMANAL} esta semana.`,
        limiteSuperado: true,
        proximoLibre: proximoLibre((semana ?? []).filter(s => s.id !== fila.id)),
      }, { status: 429 })
    }
  }

  // Cada uno en el idioma de su app. Si TMDB no da el nombre en ese idioma, va
  // el de inglés, y si no el de castellano: mejor eso que no mandar.
  const cuerpoEn = cuerpoEnFijo ?? (await nombreDe(mediaType, tmdbId, 'en')) ?? cuerpo
  const cuerpoPt = cuerpoPtFijo ?? (await nombreDe(mediaType, tmdbId, 'pt')) ?? cuerpoEn
  const porIdioma: Record<Idioma, { titulo: string; cuerpo: string }> = {
    es: { titulo, cuerpo },
    en: { titulo: tituloEn ?? TITULO_POR_IDIOMA.en, cuerpo: cuerpoEn },
    pt: { titulo: tituloPt ?? TITULO_POR_IDIOMA.pt, cuerpo: cuerpoPt },
  }

  if (!prueba) {
    let destinatarios: number
    try {
      destinatarios = await prepararRecomendacion(admin, fila.id, porIdioma.en, porIdioma.pt)
    } catch (err) {
      // No salió nada: se borra para que no ocupe un lugar en el límite.
      await admin.from('push_envios').delete().eq('id', fila.id)
      const message = (err as Error).message
      return NextResponse.json({ message }, { status: message === FALTA_SQL ? 409 : 500 })
    }
    after(async () => {
      try {
        console.log('[notificar]', JSON.stringify(await seguirRecomendacion(admin, fila.id)))
      } catch (err) {
        console.error(`[notificar] envío ${fila.id}, lo sigue el cron:`, (err as Error).message)
      }
    })
    return NextResponse.json({
      id: fila.id, prueba, titulo, cuerpo, destinatarios, enviados: 0, fallidos: 0, tokensBorrados: 0,
    })
  }

  const idiomas = await idiomasDe(admin, [user.id])

  // `entityId` es el envío: la app lo devuelve en `push_abierta`.
  const data = { url, type: 'recomendacion', entityId: String(fila.id) }
  const mensajes: ExpoMessage[] = tokens.map(({ token, userId }) => {
    const suyo = porIdioma[idiomas.get(userId) ?? 'es']
    return { token, title: suyo.titulo, body: suyo.cuerpo, data }
  })
  const resultado = await sendExpoPushMessages(mensajes)
  const borrados = await deleteDeadTokens(admin, resultado.muertos)

  const { error: updateError } = await admin
    .from('push_envios')
    .update({
      enviados: resultado.aceptados.length,
      fallidos: resultado.fallidos,
      tokens_borrados: borrados,
      tickets: resultado.aceptados.length > 0 ? resultado.aceptados : null,
      recibos_revisados_en: resultado.aceptados.length > 0 ? null : new Date().toISOString(),
    })
    .eq('id', fila.id)
  if (updateError) console.error('[notificar] no se pudo guardar el resultado:', updateError.message)

  console.log(`[notificar] envío ${fila.id}${recomendacionId == null ? ' (reseña)' : ''} (prueba): ${resultado.aceptados.length} aceptados, ${resultado.fallidos} fallidos, ${borrados} tokens borrados`)

  return NextResponse.json({
    id: fila.id,
    prueba,
    titulo,
    cuerpo,
    destinatarios: tokens.length,
    enviados: resultado.aceptados.length,
    fallidos: resultado.fallidos,
    tokensBorrados: borrados,
  })
}
