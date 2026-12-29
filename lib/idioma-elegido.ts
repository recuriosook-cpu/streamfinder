import { COOKIE_IDIOMA, COOKIE_VUELTA, type Idioma } from '@/lib/idioma'

export const SEGUNDOS_COOKIE_IDIOMA = 31536000

/**
 * El idioma de este navegador, en una cookie de un año que lee `next.config.ts`
 * para redirigir: `pt` si se eligió a mano, `pt.cuenta` si es el que la persona
 * tiene guardado en la cuenta. Lo elegido a mano vale más. Sólo en el navegador.
 */

/** Cómo se guarda en la cookie el idioma de la cuenta. */
export const valorDeCuenta = (idioma: Idioma) => `${idioma}.cuenta`

function leer(sufijo: string): Idioma | null {
  const m = new RegExp(`(?:^|; )${COOKIE_IDIOMA}=(es|en|pt)${sufijo}(?:;|$)`).exec(document.cookie)
  return m ? (m[1] as Idioma) : null
}

function escribir(valor: string, segundos: number): void {
  const segura = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${COOKIE_IDIOMA}=${valor}; path=/; max-age=${segundos}; SameSite=Lax${segura}`
}

/** El elegido a mano en este navegador. */
export const idiomaElegido = (): Idioma | null => leer('')

/** El de la cuenta con la que se entró, si no hay uno elegido a mano. */
export const idiomaDeCuenta = (): Idioma | null => leer('\\.cuenta')

export const recordarIdioma = (idioma: Idioma): void => escribir(idioma, SEGUNDOS_COOKIE_IDIOMA)

/** El de la cuenta, o `null` para olvidarlo (al cerrar sesión). No toca lo elegido a mano. */
export function recordarIdiomaDeCuenta(idioma: Idioma | null): void {
  if (idiomaElegido() || idiomaDeCuenta() === idioma) return
  if (idioma) escribir(valorDeCuenta(idioma), SEGUNDOS_COOKIE_IDIOMA)
  else escribir('', 0)
}

/**
 * Antes de salir a entrar con Google, Apple o Facebook: `/auth/callback` vuelve
 * a este idioma. Aparte de `recordarIdioma` porque no es una elección: no tiene
 * que cambiar el idioma guardado en la cuenta (`components/SincronizarIdioma.tsx`).
 */
export function recordarVuelta(idioma: Idioma): void {
  const segura = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${COOKIE_VUELTA}=${idioma}; path=/; max-age=600; SameSite=Lax${segura}`
}
