import { NextResponse, type NextRequest } from 'next/server'
import { enforceRateLimit } from '@/lib/rate-limit'
import { requireAdminClient } from '@/lib/service-role'
import { isKnownEvent, type EventProps } from '@/lib/analytics-events'
import { classifyUserAgent, motivoLinuxDeAfuera } from '@/lib/analytics-bots'
import { paisDelPedido, motivoPaisBloqueado } from '@/lib/geo'
import { aparatoDe, detectarDispositivo, esAparato, sistemaDeLaApp } from '@/lib/device'
import { esRed, esTipo } from '@/lib/compartir-datos'
import { EVENTOS_DE_PANTALLA, filaFicha, filaToque, filaVisita, type LoteInicio } from '@/lib/medicion-inicio'
import {
  scrubString,
  sanitizeProps,
  sanitizePath,
  cleanId,
  cleanUuid,
} from '@/lib/analytics-sanitize'

/**
 * POST /api/track — ingesta de eventos.
 *
 * Recibe uno o varios eventos en un solo request. El cliente los junta y los
 * manda de a lotes: una request cada 5 segundos vale mucho menos que una por
 * click.
 *
 * Dos reglas mandan sobre el resto:
 *
 *   1. **Siempre 200.** Un evento perdido no vale nada; una navegación rota
 *      vale mucho. Si el insert falla, se loguea y se contesta 200 igual. El
 *      cliente ni siquiera mira la respuesta.
 *   2. **Nada de datos personales en `props`.** Ver `sanitizeProps`: las claves
 *      que huelen a credencial se descartan enteras y los valores que parecen
 *      email o token se reemplazan por un marcador.
 *
 * Los eventos de bots se guardan marcados con `is_bot`, no se descartan. El
 * porqué está en `lib/analytics-bots.ts`: en dos palabras, marcar mal es un
 * UPDATE y descartar mal no se arregla nunca. El panel filtra `is_bot = false`.
 *
 * Además del user-agent, se mira el país que manda Vercel (`lib/geo.ts`): lo
 * que llegue de un país bloqueado en el firewall se marca como bot aunque el
 * user-agent sea de un navegador. Es lo que pasó el 13/10: tráfico de China
 * con user-agents de Chrome normales, que el filtro por user-agent no podía ver.
 */

export const runtime = 'nodejs'

/** Una lectura de una reseña, como la pide `registrar_lecturas`. */
interface Lectura { r: string; u: string | null; a: string }

/** La visita a una noticia, como la pide `noticias_registrar_lecturas`. `n`: el slug. */
interface LecturaNoticia { n: string; u: string | null; a: string; p: 'web' | 'app' }

const RUTA_NOTICIA = /^\/noticias\/([a-z0-9-]{1,90})\/?$/

/** Lo que pide `compartidos_registrar` (supabase-compartidos-2026-12-28.sql). */
interface Compartidos {
  toques: { id: string; tipo: string; contenido: string | null; u: string | null; a: string; s: string; red: string | null; propio: boolean; plataforma: string }[]
  visitas: { red: string; de: string | null; ruta: string; u: string | null; a: string; s: string; propio: boolean; plataforma: string }[]
  altas: { u: string; a: string; propio: boolean }[]
}

/** Reseñas por evento `resena_leida`. El cliente manda 12 como mucho. */
const MAX_LECTURAS_POR_EVENTO = 15

/** Tope de eventos por request. Un lote normal trae 10. */
const MAX_EVENTS_PER_BATCH = 50

/** Igual que el resto de los endpoints proxy. */
const RATE_LIMIT = 60

// ── Tipos ──────────────────────────────────────────────────────────────────

interface IncomingEvent {
  name?: unknown
  props?: unknown
  path?: unknown
  user_id?: unknown
  anon_id?: unknown
  session_id?: unknown
  platform?: unknown
}

interface EventRow {
  user_id: string | null
  anon_id: string
  session_id: string
  name: string
  props: EventProps
  platform: string
  path: string | null
  is_bot: boolean
  /** Qué patrón matcheó. Sirve para auditar el filtro sin adivinar. */
  bot_reason: string | null
  /** De `x-vercel-ip-country`. Ver `supabase-pais-real-2026-10.sql`. */
  country?: string | null
}

/**
 * La columna `country` todavía no existe: falta correr la migración. PostgREST
 * contesta PGRST204 ("Could not find the 'country' column").
 */
function faltaColumnaPais(error: { code?: string; message?: string }): boolean {
  return error.code === 'PGRST204' || (error.message ?? '').includes("'country' column")
}

/**
 * La fila sin la clave `country`. Borrada, no en `undefined`: en un insert de
 * varias filas supabase-js arma la lista de columnas con las claves, y una clave
 * en `undefined` vuelve a pedir la columna que falta.
 */
function sinPais(row: EventRow): EventRow {
  const copia = { ...row }
  delete copia.country
  return copia
}

// ── Handler ────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // El 429 es la única respuesta que no es 200. Es la que corta el abuso, y a
  // esa altura todavía no se tocó la base.
  const limited = enforceRateLimit(req, {}, RATE_LIMIT)
  if (limited) return limited

  // A partir de acá, pase lo que pase, se contesta 200.
  try {
    const body = await req.json().catch(() => null)
    if (!body) return NextResponse.json({ ok: true, accepted: 0 })

    // Acepta `{ events: [...] }`, un array pelado, o un evento suelto.
    // Una sola vez por request: el user-agent es del request, no del evento, y
    // un lote trae hasta 50 eventos del mismo navegador.
    const uaVerdict = classifyUserAgent(req.headers.get('user-agent'))
    const country = paisDelPedido(req.headers)
    // El sistema de la app nativa (android | ios), que la app no manda: sale
    // del user-agent de su cliente HTTP. Ver `sistemaDeLaApp`.
    const sistema = sistemaDeLaApp(req.headers.get('user-agent'))
    const aparatoWeb = aparatoDe(detectarDispositivo(req.headers.get('user-agent')))
    // Si el user-agent ya dijo bot, gana su motivo, que es más específico.
    // Después, el navegador automatizado del 23/10 (ver `motivoLinuxDeAfuera`).
    const bloqueado = motivoPaisBloqueado(country)
      ?? motivoLinuxDeAfuera(req.headers.get('user-agent'), country)
    const verdict = !uaVerdict.isBot && bloqueado
      ? { isBot: true, reason: bloqueado }
      : uaVerdict

    const rawEvents: unknown[] = Array.isArray(body)
      ? body
      : Array.isArray((body as { events?: unknown }).events)
        ? ((body as { events: unknown[] }).events)
        : [body]

    if (rawEvents.length === 0) return NextResponse.json({ ok: true, accepted: 0 })

    const rows: EventRow[] = []
    const lecturas: Lectura[] = []
    const noticias: LecturaNoticia[] = []
    const compartidos: Compartidos = { toques: [], visitas: [], altas: [] }
    const inicio: LoteInicio = { visitas: [], toques: [], fichas: [] }
    let discarded = 0

    for (const raw of rawEvents.slice(0, MAX_EVENTS_PER_BATCH)) {
      if (!raw || typeof raw !== 'object') { discarded++; continue }
      const ev = raw as IncomingEvent

      // Lista blanca. Un nombre que no está se descarta sin decir nada: si el
      // endpoint contestara "nombre inválido", le estaría explicando a quien lo
      // sondea cómo mandar algo que sí entre.
      if (!isKnownEvent(ev.name)) { discarded++; continue }

      const anonId = cleanId(ev.anon_id)
      const sessionId = cleanId(ev.session_id)
      if (!anonId || !sessionId) { discarded++; continue }

      // Las lecturas de reseñas no son un evento del panel: van a su tabla, y
      // las de un bot no cuentan. Quién puede contar (una vez por día, nunca
      // el autor) lo decide la base.
      if (ev.name === 'resena_leida') {
        const crudas = (ev.props ?? {}) as { ids?: unknown; automatizado?: unknown }
        if (verdict.isBot || crudas.automatizado === true || typeof crudas.ids !== 'string') { discarded++; continue }
        for (const id of crudas.ids.split(',').slice(0, MAX_LECTURAS_POR_EVENTO)) {
          const r = cleanUuid(id)
          if (r) lecturas.push({ r, u: cleanUuid(ev.user_id), a: anonId })
        }
        continue
      }

      // Los compartidos van a sus tablas. Los de un bot no cuentan.
      if (ev.name === 'compartido' || ev.name === 'compartido_visita') {
        const p = (ev.props ?? {}) as Record<string, unknown>
        const red = esRed(p.red) ? p.red : null
        const base = { a: anonId, s: sessionId, propio: p.propio === true, plataforma: ev.platform === 'mobile' ? 'mobile' : 'web' }
        const id = cleanUuid(p.id)
        const ruta = sanitizePath(ev.path)
        if (verdict.isBot || p.automatizado === true) { discarded++; continue }
        if (ev.name === 'compartido' && id && esTipo(p.tipo)) {
          const contenido = cleanId(p.contenido, 120)
          compartidos.toques.push({
            ...base, id, tipo: p.tipo, red,
            contenido: contenido && scrubString(contenido),
            u: cleanUuid(p.quien) ?? cleanUuid(ev.user_id),
          })
        } else if (ev.name === 'compartido_visita' && red && ruta) {
          compartidos.visitas.push({ ...base, red, de: cleanUuid(p.de), ruta, u: cleanUuid(ev.user_id) })
        } else discarded++
        continue
      }

      // Lo que se vio y se tocó en el inicio y en "Qué ver" de la app, a sus tablas.
      const dePantalla = EVENTOS_DE_PANTALLA[ev.name]
      if (dePantalla) {
        const p = (ev.props ?? {}) as Record<string, unknown>
        const quien = { a: anonId, u: cleanUuid(ev.user_id), pantalla: dePantalla.pantalla }
        const visita = dePantalla.que === 'visita' ? filaVisita(p, quien, sistema) : null
        const toque = dePantalla.que === 'toque' ? filaToque(p, quien) : null
        if (verdict.isBot || (!visita && !toque)) { discarded++; continue }
        if (visita) inicio.visitas.push(visita)
        if (toque) inicio.toques.push(toque)
        continue
      }

      const props = sanitizeProps(ev.props)
      if (props === null) { discarded++; continue }  // se pasó de 2KB

      // En los eventos de la app, `os` lo pone el servidor y pisa lo que haya
      // mandado el cliente: es la única fuente que separa Android de iPhone.
      const esApp = ev.platform === 'mobile'
      if (esApp) {
        if (sistema) props.os = sistema
        else delete props.os
        delete props.aparato
      } else if (!esAparato(props.aparato)) {
        // Computadora o celular. El navegador lo manda (separa el iPad de una
        // Mac, que acá no se puede); un bundle viejo no, y sale del user-agent.
        props.aparato = aparatoWeb
      }

      // Lo mandó un navegador automatizado (`navigator.webdriver`): pruebas
      // con Puppeteer o Playwright que se hacen pasar por un celular.
      const automatizado = props.automatizado === true && !verdict.isBot

      // Una cuenta nueva: si ese navegador (o esa instalación de la app) había
      // llegado por un link compartido, la base anota de quién era.
      const alta = ev.name === 'signup_completed' ? cleanUuid(ev.user_id) : null
      if (alta && !verdict.isBot && !automatizado) {
        compartidos.altas.push({ u: alta, a: anonId, propio: props.propio === true })
      }

      // Una ficha abierta desde una de esas dos pantallas: se guarda también de qué sección vino.
      const ficha = ev.name === 'media_opened' && esApp && !verdict.isBot
        ? filaFicha(props, { a: anonId, u: cleanUuid(ev.user_id) })
        : null
      if (ficha) inicio.fichas.push(ficha)

      // Quién entró a cada noticia, para /admin/noticias. El evento se guarda
      // igual; acá sólo se descartan los robots y los aparatos del dueño. Que
      // cuente una vez cada 24 horas lo decide la base.
      const ruta = sanitizePath(ev.path)
      const noticia = ev.name === 'page_view' ? ruta?.match(RUTA_NOTICIA)?.[1] : null
      if (noticia && !verdict.isBot && !automatizado && props.propio !== true) {
        noticias.push({ n: noticia, u: cleanUuid(ev.user_id), a: anonId, p: esApp ? 'app' : 'web' })
      }

      rows.push({
        // Sin verificar contra la sesión a propósito: el user_id acá es una
        // pista para agrupar, no una credencial. Nada se autoriza en base a
        // esta columna, así que un valor falseado sólo ensucia la métrica de
        // quien lo mande. Verificarlo costaría una lectura de cookies por
        // request y no compraría nada.
        user_id:    cleanUuid(ev.user_id),
        anon_id:    anonId,
        session_id: sessionId,
        name:       ev.name,
        props,
        platform:   esApp ? 'mobile' : 'web',
        path:       ruta,
        is_bot:     verdict.isBot || automatizado,
        bot_reason: automatizado ? 'navegador-automatizado' : verdict.reason,
        country,
      })
    }

    const hayCompartidos = Object.values(compartidos).some(l => l.length > 0)
    const hayInicio = Object.values(inicio).some(l => l.length > 0)
    if (rows.length === 0 && lecturas.length === 0 && !hayCompartidos && !hayInicio) {
      return NextResponse.json({ ok: true, accepted: 0, discarded })
    }

    const { admin, failure } = requireAdminClient('track')
    if (failure) {
      // `requireAdminClient` devuelve un 500 ya armado. Acá no sirve: perder un
      // evento no puede verse como un error del lado del navegador.
      console.error('[track] sin service role — se descartaron', rows.length, 'eventos')
      return NextResponse.json({ ok: true, accepted: 0, reason: 'not_configured' })
    }

    if (lecturas.length > 0) {
      const { error: errLecturas } = await admin.rpc('registrar_lecturas', { p_lote: lecturas })
      if (errLecturas) console.error('[track] lecturas:', errLecturas.message)
    }
    if (noticias.length > 0) {
      const { error: errNoticias } = await admin.rpc('noticias_registrar_lecturas', { p_lote: noticias })
      if (errNoticias) console.error('[track] noticias:', errNoticias.message)
    }
    if (hayCompartidos) {
      const { error: errCompartidos } = await admin.rpc('compartidos_registrar', { p_lote: compartidos })
      if (errCompartidos) console.error('[track] compartidos:', errCompartidos.message)
    }
    if (hayInicio) {
      const { error: errInicio } = await admin.rpc('inicio_registrar', { p_lote: inicio })
      if (errInicio) console.error('[track] inicio:', errInicio.message)
    }
    if (rows.length === 0) return NextResponse.json({ ok: true, accepted: 0, discarded })

    let { error } = await admin.from('analytics_events').insert(rows)
    if (error && faltaColumnaPais(error)) {
      // Sin la migración se guarda como antes, sin país. La marca de bot por
      // país sí queda: va en `is_bot`/`bot_reason`, que ya existen.
      console.warn('[track] falta correr supabase-pais-real-2026-10.sql')
      ;({ error } = await admin
        .from('analytics_events')
        .insert(rows.map(sinPais)))
    }
    if (error) {
      console.error('[track] insert falló:', error.message)
      return NextResponse.json({ ok: true, accepted: 0, reason: 'insert_failed' })
    }

    return NextResponse.json({ ok: true, accepted: rows.length, discarded })
  } catch (err: unknown) {
    console.error('[track] error inesperado:', (err as Error).message)
    return NextResponse.json({ ok: true, accepted: 0 })
  }
}
