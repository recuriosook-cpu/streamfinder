// SERVER-ONLY en lo que lee la base; `normalizarIdioma` y `idiomaTmdb` son puras.

import type { SupabaseClient } from '@supabase/supabase-js'
import { DE_ESPANA, LATINO } from './tmdb-castellano'

/**
 * El idioma de cada usuario, para lo que escribe el servidor: las push, la
 * bandeja de la app, "Ferlage te recomienda ver" y "Tu resumen semanal".
 *
 * Lo decide la app (el idioma del teléfono, o el que se elija en Ajustes) y lo
 * guarda en `profiles.idioma` (supabase-idioma-2026-10.sql). NULL —versiones
 * anteriores de la app, o la web en castellano— es español: es lo que todos
 * recibían hasta la 1.0.16. El portugués (de Brasil) lo guarda la app desde la
 * 1.0.29, y la web (`components/SincronizarIdioma.tsx`).
 *
 * Todo lo que lee la columna tolera que el SQL todavía no se haya corrido: si
 * la columna no existe, todos en español, como antes.
 */

export type Idioma = 'es' | 'en' | 'pt'

export const IDIOMA_POR_DEFECTO: Idioma = 'es'

/** 'en' y sus variantes ('en-US', 'EN') son inglés; 'pt', 'pt-BR' y 'pt-PT', portugués; cualquier otra cosa, español. */
export function normalizarIdioma(v: unknown): Idioma {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : ''
  return s.startsWith('en') ? 'en' : s.startsWith('pt') ? 'pt' : 'es'
}

/**
 * El texto en el idioma pedido: `tr(idioma, 'Guardar', 'Salvar', 'Save')`. Sin
 * inglés, en inglés sale el castellano: sirve para lo que se escribe igual. En los componentes de cliente, `useTr()`.
 */
export function tr<T>(idioma: Idioma, es: T, pt: T, en: T = es): T {
  return idioma === 'pt' ? pt : idioma === 'en' ? en : es
}

/**
 * El parámetro `language` de TMDB para cada idioma. El castellano es el latino,
 * salvo para quien eligió España (`espana`). Ver `lib/tmdb-castellano.ts`.
 *
 * En el navegador alcanza con `idiomaTmdb(idioma)`: sabe si eligió España por
 * `fijarTitulosDeEspana`. En el servidor hay que decírselo.
 */
export function idiomaTmdb(idioma: Idioma, espana = deEspana): string {
  return idioma === 'es' ? (espana ? DE_ESPANA : LATINO) : LOCALES[idioma]
}

/**
 * Si quien mira eligió España como país (a mano: el que sale de la IP no
 * cuenta). Lo pone `CountryContext`, sólo en el navegador: en el servidor esta
 * variable la comparten todas las visitas y queda siempre en `false`.
 */
let deEspana = false
export function fijarTitulosDeEspana(si: boolean): void {
  if (typeof window !== 'undefined') deEspana = si
}
export const titulosDeEspana = (): boolean => deEspana

/** Lo mismo para las rutas de `/api`, en la URL: así la CDN guarda las dos versiones aparte. */
export const paramTitulos = (): string => (deEspana ? '&titulos=ES' : '')
export const pideTitulosDeEspana = (sp: URLSearchParams): boolean => sp.get('titulos') === 'ES'

const LOCALES: Record<Idioma, string> = { es: 'es-AR', en: 'en-US', pt: 'pt-BR' }

/** El formato de fechas y números, que sigue siendo el argentino. Para `Intl`, `toLocaleString`, `toLocaleDateString` y `localeCompare`. */
export const localeDe = (idioma: Idioma): string => LOCALES[idioma]

/** El `locale` de Open Graph, para desparramar en la metadata: en castellano, nada (lo pone el layout raíz). */
export const localeOg = (idioma: Idioma) => idioma === 'es' ? {} : { locale: tr(idioma, '', 'pt_BR', 'en_US') }

/** La columna no existe: falta correr supabase-idioma-2026-10.sql. */
function faltaLaColumna(error: { code?: string; message?: string }): boolean {
  if (error.code === '42703' || error.code === 'PGRST204') return true
  return (error.message ?? '').toLowerCase().includes('idioma')
}

let avisoFaltaColumna = false

function avisarFaltaColumna() {
  if (avisoFaltaColumna) return
  avisoFaltaColumna = true
  console.warn('[idioma] falta correr supabase-idioma-2026-10.sql: todos en español')
}

/** El idioma de una persona. Nunca tira: ante cualquier problema, español. */
export async function idiomaDe(admin: SupabaseClient, userId: string): Promise<Idioma> {
  const { data, error } = await admin.from('profiles').select('idioma').eq('id', userId).maybeSingle()
  if (error) {
    if (faltaLaColumna(error)) avisarFaltaColumna()
    else console.error('[idioma] no se pudo leer el idioma:', error.message)
    return IDIOMA_POR_DEFECTO
  }
  return normalizarIdioma((data as { idioma?: unknown } | null)?.idioma)
}

/**
 * El idioma de varias personas, en tandas. Los que no aparecen (o si la
 * consulta falla) quedan en español: quien llama usa `.get(id) ?? 'es'`.
 */
export async function idiomasDe(admin: SupabaseClient, ids: string[]): Promise<Map<string, Idioma>> {
  const mapa = new Map<string, Idioma>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin.from('profiles').select('id, idioma').in('id', ids.slice(i, i + 200))
    if (error) {
      if (faltaLaColumna(error)) avisarFaltaColumna()
      else console.error('[idioma] no se pudieron leer los idiomas:', error.message)
      return mapa
    }
    for (const row of (data ?? []) as { id: string; idioma: unknown }[]) {
      const idioma = normalizarIdioma(row.idioma)
      if (idioma !== IDIOMA_POR_DEFECTO) mapa.set(row.id, idioma)
    }
  }
  return mapa
}

/**
 * De esas personas, las que eligieron España a mano: reciben los títulos de
 * allá. El país que sale de la IP (`country_source = 'auto'`) no cuenta.
 */
export async function eligieronEspana(admin: SupabaseClient, ids: string[]): Promise<Set<string>> {
  const salida = new Set<string>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin.from('profiles').select('id')
      .in('id', ids.slice(i, i + 200)).eq('country', 'ES').eq('country_source', 'manual')
    if (error) {
      console.error('[idioma] no se pudo leer quién eligió España:', error.message)
      return salida
    }
    for (const fila of (data ?? []) as { id: string }[]) salida.add(fila.id)
  }
  return salida
}

// ── El idioma de cada página ─────────────────────────────────────────────────
//
// Lo dice la URL:
//
//   · Portugués: todo el sitio, con las mismas rutas y `/pt` adelante
//     (`/pt`, `/pt/movie/[id]`, `/pt/comunidad`, `/pt/privacidad`).
//   · Inglés: lo mismo con `/en` (`/en/comunidad`), salvo las páginas que ya
//     existían con su nombre en inglés: `/en/tv/[id]/season/[n]`,
//     `/en/privacy`, `/en/terms`, `/en/support` y `/en/delete-account`.
//   · Castellano: lo demás, como siempre.
//
// Los componentes de servidor reciben el idioma por prop (`idioma`); los de
// cliente lo sacan de la URL con `useIdioma()` y `useTr()`
// (`components/useIdioma.ts`). Los links internos se escriben sin idioma y se
// los pone `components/Enlace.tsx` (y `components/useRouter.ts`).
//
// Cuál ve cada persona: el que eligió a mano (`components/CambiarIdioma.tsx`) o
// tiene guardado en la cuenta y, si no, el del navegador. Nunca según el país.
// Son redirecciones de `next.config.ts`, que Vercel resuelve antes de la CDN y
// sin ejecutar nada. Los rastreadores nunca se redirigen.

/** La cookie con el idioma elegido a mano (`pt`) o el de la cuenta (`pt.cuenta`). La lee `next.config.ts`. */
export const COOKIE_IDIOMA = 'glynbox_idioma'
/** El idioma de la página desde la que se salió a entrar con Google, Apple o Facebook. Dura 10 minutos y no es una elección. */
export const COOKIE_VUELTA = 'glynbox_vuelta'

/** El primer tramo de las rutas que tienen versión en portugués y en inglés (además de la portada). */
export const SECCIONES = [
  'actor', 'ajustes', 'anunciantes', 'auth', 'comunidad', 'contacto', 'descargar', 'director', 'eliminar-cuenta',
  'estrenos', 'favorites', 'generos', 'guias', 'importar', 'listas', 'movie', 'onboarding', 'platform', 'privacidad',
  'profile', 'que-ver', 'review', 'ruleta', 'search', 'sobre', 'soporte', 'terminos', 'tv', 'usuario', 'wrapped',
] as const

const CON_VERSION = new RegExp(`^/(?:(?:${SECCIONES.join('|')})(?=[/?#]|$)|(?=[?#]|$))`)
/** Rutas de esas secciones que no son páginas: la vuelta del login y las imágenes de `public/guias`. */
const SIN_VERSION = /^\/auth\/callback|^\/guias\/[^/?#]+\.\w+(?:[?#]|$)/

export function idiomaDeRuta(pathname: string | null | undefined): Idioma {
  const m = /^\/(en|pt)(?=\/|$)/.exec(pathname ?? '')
  return m ? (m[1] as Idioma) : 'es'
}

/** Las páginas cuya ruta en inglés no es la de castellano con `/en` adelante. */
const ES_A_EN: [RegExp, string][] = [
  [/^\/tv\/(\d+)\/temporada\/(\d+)$/, '/en/tv/$1/season/$2'],
  [/^\/privacidad$/, '/en/privacy'],
  [/^\/terminos$/, '/en/terms'],
  [/^\/soporte$/, '/en/support'],
  [/^\/eliminar-cuenta$/, '/en/delete-account'],
]
const EN_A_ES: [RegExp, string][] = [
  [/^\/en\/tv\/(\d+)\/season\/(\d+)$/, '/tv/$1/temporada/$2'],
  [/^\/en\/privacy$/, '/privacidad'],
  [/^\/en\/terms$/, '/terminos'],
  [/^\/en\/support$/, '/soporte'],
  [/^\/en\/delete-account$/, '/eliminar-cuenta'],
]

/**
 * Un link interno en el idioma de la página: `/comunidad` → `/pt/comunidad` o
 * `/en/comunidad`, `/privacidad` → `/en/privacy`. Sólo las rutas que tienen
 * esa versión: los links de afuera, `/api`, `/admin`, las imágenes y lo que ya
 * tiene idioma quedan igual.
 */
export function conIdioma(idioma: Idioma, href: string): string {
  if (idioma === 'es' || !CON_VERSION.test(href) || SIN_VERSION.test(href)) return href
  const [, ruta, resto] = /^([^?#]*)([\s\S]*)$/.exec(href)!
  if (ruta === '/') return `/${idioma}${resto}`
  if (idioma === 'en') for (const [de, a] of ES_A_EN) if (de.test(ruta)) return ruta.replace(de, a) + resto
  return `/${idioma}${href}`
}

/** La ruta sin el idioma, como en castellano: `/pt/comunidad` → `/comunidad`, `/en/privacy` → `/privacidad`. */
export function sinIdioma(pathname: string): string {
  if (idiomaDeRuta(pathname) === 'es') return pathname
  for (const [de, a] of EN_A_ES) if (de.test(pathname)) return pathname.replace(de, a)
  return pathname.slice(3) || '/'
}

/** La misma página en otro idioma, o `null` si no la tiene. */
export function rutaEn(idioma: Idioma, pathname: string): string | null {
  const base = sinIdioma(pathname)
  if (idioma === 'es') return base
  const ruta = conIdioma(idioma, base)
  return ruta === base ? null : ruta
}

/**
 * Los hreflang de una página que está en los tres idiomas, para
 * `alternates.languages` de la metadata. `ruta` es la de castellano. `x-default` es el castellano.
 */
export function alternativasDe(ruta: string): Record<string, string> {
  const url = (r: string) => `https://www.glynbox.com${r === '/' ? '' : r}`
  return {
    es: url(ruta),
    en: url(conIdioma('en', ruta)),
    'pt-BR': url(conIdioma('pt', ruta)),
    'x-default': url(ruta),
  }
}

/** `/movie/27205`, `/en/movie/27205` o `/pt/movie/27205`. */
export function rutaFicha(idioma: Idioma, tipo: 'movie' | 'tv', id: number | string): string {
  return `${idioma === 'es' ? '' : `/${idioma}`}/${tipo}/${id}`
}

/** `/tv/1399/temporada/2`, `/en/tv/1399/season/2` o `/pt/tv/1399/temporada/2`. */
export function rutaTemporada(idioma: Idioma, id: number | string, n: number | string): string {
  return idioma === 'en' ? `/en/tv/${id}/season/${n}` : `${idioma === 'pt' ? '/pt' : ''}/tv/${id}/temporada/${n}`
}

/** El país de las fichas: el del bloque "Dónde ver" y el de entrada del selector. */
export const paisDeFicha = (idioma: Idioma) => tr(idioma, 'AR', 'BR', 'US')

/** "A", "A and B", "A, B and C" (con "y" en castellano y "e" en portugués). */
export function enumerarEn(xs: string[], idioma: Idioma): string {
  if (xs.length <= 1) return xs[0] ?? ''
  return `${xs.slice(0, -1).join(', ')} ${tr(idioma, 'y', 'e', 'and')} ${xs[xs.length - 1]}`
}
