/**
 * Lectura del informe de mediación de AdMob (la red de AdMob más Liftoff e
 * InMobi): por día para Potion Bottle, y por mes y por app para toda la cuenta.
 *
 * AdMob sí tiene una API de informes (a diferencia de Play, que deja CSVs en
 * un bucket): `mediationReport:generate` devuelve filas por día, formato de
 * anuncio y país. Este módulo pide el token, arma el pedido y devuelve filas
 * listas para guardar.
 *
 * Sólo corre en el servidor: usa el secreto del cliente OAuth y un refresh
 * token, que dan acceso de lectura a toda la cuenta de AdMob.
 *
 * ── Por qué OAuth de usuario y no una cuenta de servicio ──────────────────
 *
 * Porque la API de AdMob no acepta cuentas de servicio: no hay forma de
 * invitar una a la cuenta de AdMob, como sí se hace en Play Console. Lo único
 * que sirve es el permiso de una persona con acceso a la cuenta, dado una vez
 * con `scripts/admob-token.mjs`, que devuelve un refresh token. Con ese token
 * el cron pide un access token nuevo en cada corrida.
 *
 * El refresh token deja de andar en tres casos, y los tres dan `invalid_grant`:
 *   1. La pantalla de consentimiento del proyecto quedó en "Prueba" (Testing):
 *      ahí Google lo vence a los 7 días. Tiene que estar "En producción".
 *   2. Se cambió la contraseña de la cuenta de Google o se revocó el acceso.
 *   3. Pasaron seis meses sin usarlo. Con el cron diario no pasa.
 * En cualquiera de los tres, se vuelve a correr el script y se reemplaza la
 * variable en Vercel.
 *
 * ── Cómo se configura ─────────────────────────────────────────────────────
 *
 * Tres variables de entorno en Vercel (Production y Preview):
 *
 *   ADMOB_CLIENT_ID       Del cliente OAuth de tipo "App de escritorio" del
 *   ADMOB_CLIENT_SECRET   proyecto de Google Cloud con la API de AdMob activa.
 *   ADMOB_REFRESH_TOKEN   El que imprime `scripts/admob-token.mjs`.
 *
 * ── Los días y la moneda ──────────────────────────────────────────────────
 *
 * Los días son los de la zona horaria de la cuenta de AdMob, que la API no
 * deja cambiar: no son exactamente los días de Argentina del resto del panel.
 * La moneda se pide en dólares, para que no dependa de cómo esté configurada
 * la cuenta.
 */

import { APPS_GANANCIAS } from '@/lib/admob-meses'

// ── La cuenta ─────────────────────────────────────────────────────────────────

/**
 * El editor de AdMob, el mismo para todas las apps (los ID de cada una están en
 * `lib/admob-meses.ts`). Va escrito acá y no por entorno por lo mismo que el paquete de Play: no
 * cambian sin publicar otra app.
 */
export const EDITOR_ADMOB = 'pub-7004694054304140'

export const MONEDA_ADMOB = 'USD'

// ── Configuración ──────────────────────────────────────────────────────────

export interface ConfigAdMob {
  clientId: string
  clientSecret: string
  refreshToken: string
}

export type ResultadoConfigAdMob =
  | { ok: true; config: ConfigAdMob }
  | { ok: false; faltan: string[] }

/** Se reporta qué variable falta, no un "sin configurar" que no dice cuál. */
export function leerConfigAdMob(): ResultadoConfigAdMob {
  const clientId = process.env.ADMOB_CLIENT_ID?.trim()
  const clientSecret = process.env.ADMOB_CLIENT_SECRET?.trim()
  const refreshToken = process.env.ADMOB_REFRESH_TOKEN?.trim()

  const faltan: string[] = []
  if (!clientId) faltan.push('ADMOB_CLIENT_ID')
  if (!clientSecret) faltan.push('ADMOB_CLIENT_SECRET')
  if (!refreshToken) faltan.push('ADMOB_REFRESH_TOKEN')

  if (!clientId || !clientSecret || !refreshToken) return { ok: false, faltan }
  return { ok: true, config: { clientId, clientSecret, refreshToken } }
}

// ── Token ──────────────────────────────────────────────────────────────────

const TOKEN_URL = 'https://oauth2.googleapis.com/token'

export type ResultadoToken =
  | { ok: true; token: string }
  /** `invalid_grant`: el refresh token venció o lo revocaron. Ver arriba. */
  | { ok: false; vencido: boolean; detalle: string }

/** Una corrida del cron hace dos pedidos por día: no hace falta cachear el token. */
async function obtenerToken(config: ConfigAdMob): Promise<ResultadoToken> {
  try {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: config.refreshToken,
      }),
      cache: 'no-store',
    })
    const json = await res.json().catch(() => ({})) as { access_token?: string; error?: string; error_description?: string }
    if (res.ok && json.access_token) return { ok: true, token: json.access_token }
    return {
      ok: false,
      vencido: json.error === 'invalid_grant',
      detalle: `HTTP ${res.status}: ${json.error ?? ''} ${json.error_description ?? ''}`.trim(),
    }
  } catch (err) {
    return { ok: false, vencido: false, detalle: (err as Error).message }
  }
}

// ── Informe ────────────────────────────────────────────────────────────────

/** Un día de un formato en un país, de una app. */
export interface FilaAdMob {
  /** El ID de la app en AdMob: Android y iPhone van aparte. */
  app: string
  /** `YYYY-MM-DD`, en la zona horaria de la cuenta de AdMob. */
  fecha: string
  /** Como lo nombra AdMob: `REWARDED`, `INTERSTITIAL`, `BANNER`… */
  formato: string
  /** ISO de dos letras. `ZZ` si AdMob no lo sabe. */
  pais: string
  /** En millonésimas de `MONEDA_ADMOB`, que es como lo da la API. */
  gananciaMicros: number
  impresiones: number
  solicitudes: number
  solicitudesConAnuncio: number
  clics: number
}

type FallaInforme =
  | { estado: 'token_vencido'; detalle: string }
  /** 403: la cuenta que dio el permiso no tiene acceso a la cuenta de AdMob, o la API no está activa. */
  | { estado: 'sin_permiso'; detalle: string }
  | { estado: 'error'; detalle: string }

export type ResultadoInforme = { estado: 'ok'; filas: FilaAdMob[] } | FallaInforme

type FechaApi = { year: number; month: number; day: number }

function aFechaApi(iso: string): FechaApi {
  const [year, month, day] = iso.split('-').map(Number)
  return { year, month, day }
}

/** Los valores de la API vienen como string (`integerValue`, `microsValue`). */
function entero(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(n) : 0
}

/**
 * La ganancia en micros del informe de mediación, o `null` si no se entiende.
 * Suele venir en `microsValue`; el ejemplo de la documentación
 * usa `decimal_value`, también en micros.
 */
function microsDe(v: Record<string, unknown> | undefined): number | null {
  const crudo = v?.microsValue ?? v?.decimalValue ?? v?.decimal_value
  if (crudo === undefined || crudo === null || crudo === '') return null
  const n = Number(crudo)
  return Number.isFinite(n) ? Math.round(n) : null
}

type Valor = { value?: string; integerValue?: string; microsValue?: string; doubleValue?: number }
type RespuestaFila = {
  row?: {
    dimensionValues?: Record<string, Valor>
    metricValues?: Record<string, Valor>
  }
}

/** Pide el informe de mediación y devuelve las partes de la respuesta sin interpretar. */
async function pedirInforme(
  config: ConfigAdMob,
  reportSpec: Record<string, unknown>,
): Promise<{ estado: 'ok'; partes: RespuestaFila[] } | FallaInforme> {
  const token = await obtenerToken(config)
  if (!token.ok) {
    return token.vencido
      ? { estado: 'token_vencido', detalle: token.detalle }
      : { estado: 'error', detalle: `sin token: ${token.detalle}` }
  }

  let res: Response
  try {
    res = await fetch(
      `https://admob.googleapis.com/v1/accounts/${EDITOR_ADMOB}/mediationReport:generate`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportSpec }),
        cache: 'no-store',
      },
    )
  } catch (err) {
    return { estado: 'error', detalle: (err as Error).message }
  }

  if (res.status === 403) return { estado: 'sin_permiso', detalle: (await res.text()).slice(0, 300) }
  if (!res.ok) return { estado: 'error', detalle: `HTTP ${res.status}: ${(await res.text()).slice(0, 300)}` }

  // La respuesta es un arreglo: un `header`, una `row` por fila y un `footer`.
  try {
    const partes = await res.json() as RespuestaFila[]
    return { estado: 'ok', partes: Array.isArray(partes) ? partes : [] }
  } catch (err) {
    return { estado: 'error', detalle: `respuesta ilegible: ${(err as Error).message}` }
  }
}

/**
 * Las filas del informe entre `desde` y `hasta` (`YYYY-MM-DD`, inclusive),
 * por día, app, formato y país, sólo de Potion Bottle (Android y iPhone).
 */
export async function informeAdMob(
  config: ConfigAdMob,
  desde: string,
  hasta: string,
): Promise<ResultadoInforme> {
  const informe = await pedirInforme(config, {
    dateRange: { startDate: aFechaApi(desde), endDate: aFechaApi(hasta) },
    dimensions: ['DATE', 'APP', 'FORMAT', 'COUNTRY'],
    metrics: ['ESTIMATED_EARNINGS', 'IMPRESSIONS', 'AD_REQUESTS', 'MATCHED_REQUESTS', 'CLICKS'],
    dimensionFilters: [{ dimension: 'APP', matchesAny: { values: APPS_GANANCIAS.potion } }],
    localizationSettings: { currencyCode: MONEDA_ADMOB },
  })
  if (informe.estado !== 'ok') return informe

  const filas: FilaAdMob[] = []
  for (const parte of informe.partes) {
    if (!parte.row) continue
    const d = parte.row.dimensionValues ?? {}
    const m = parte.row.metricValues ?? {}

    // `DATE` viene como `20261019`.
    const crudo = d.DATE?.value ?? ''
    const app = d.APP?.value ?? ''
    const gananciaMicros = microsDe(m.ESTIMATED_EARNINGS)
    // Mejor fallar que guardar un cero inventado.
    if (!/^\d{8}$/.test(crudo) || !app || gananciaMicros === null) {
      return { estado: 'error', detalle: `fila que no se entiende: ${JSON.stringify(parte.row).slice(0, 300)}` }
    }
    const fecha = `${crudo.slice(0, 4)}-${crudo.slice(4, 6)}-${crudo.slice(6, 8)}`

    const pais = (d.COUNTRY?.value ?? '').toUpperCase()
    filas.push({
      app,
      fecha,
      // La API los manda en minúscula (`rewarded`) aunque la documentación
      // los escriba en mayúscula. Se guardan en mayúscula, como los nombra
      // el panel.
      formato: (d.FORMAT?.value || 'desconocido').toUpperCase(),
      pais: /^[A-Z]{2}$/.test(pais) ? pais : 'ZZ',
      gananciaMicros,
      impresiones: entero(m.IMPRESSIONS?.integerValue),
      solicitudes: entero(m.AD_REQUESTS?.integerValue),
      solicitudesConAnuncio: entero(m.MATCHED_REQUESTS?.integerValue),
      clics: entero(m.CLICKS?.integerValue),
    })
  }

  return { estado: 'ok', filas }
}

export interface MesAdMob {
  /** `YYYY-MM-01`. */
  mes: string
  /** El ID de la app en AdMob (`ca-app-pub-…~…`). */
  app: string
  /** En millonésimas de `MONEDA_ADMOB`. */
  gananciaMicros: number
}

/**
 * Lo ganado por mes y por app en TODA la cuenta: la red de AdMob más las de
 * mediación (Liftoff, InMobi). AdMob puede no mandar fila para un mes sin
 * movimiento: completarlo es de quien llama.
 */
export async function gananciaMensualAdMob(
  config: ConfigAdMob,
  desde: string,
  hasta: string,
): Promise<{ estado: 'ok'; meses: MesAdMob[] } | FallaInforme> {
  const informe = await pedirInforme(config, {
    dateRange: { startDate: aFechaApi(desde), endDate: aFechaApi(hasta) },
    dimensions: ['MONTH', 'APP'],
    metrics: ['ESTIMATED_EARNINGS'],
    localizationSettings: { currencyCode: MONEDA_ADMOB },
  })
  if (informe.estado !== 'ok') return informe

  const meses: MesAdMob[] = []
  for (const parte of informe.partes) {
    if (!parte.row) continue
    // `MONTH` viene como `202610`.
    const crudo = parte.row.dimensionValues?.MONTH?.value ?? ''
    const app = parte.row.dimensionValues?.APP?.value ?? ''
    const gananciaMicros = microsDe(parte.row.metricValues?.ESTIMATED_EARNINGS)
    // Mejor fallar que guardar un cero inventado.
    if (!/^\d{6}$/.test(crudo) || !app || gananciaMicros === null) {
      return { estado: 'error', detalle: `fila que no se entiende: ${JSON.stringify(parte.row).slice(0, 300)}` }
    }
    meses.push({ mes: `${crudo.slice(0, 4)}-${crudo.slice(4, 6)}-01`, app, gananciaMicros })
  }
  return { estado: 'ok', meses }
}
