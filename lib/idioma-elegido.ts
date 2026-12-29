import { COOKIE_IDIOMA, COOKIE_VUELTA, normalizarIdioma, type Idioma } from '@/lib/idioma'

/**
 * El idioma elegido a mano en este navegador, en una cookie de un año. La lee
 * `next.config.ts` para no redirigir (o redirigir) según lo elegido. Sólo en el
 * navegador.
 */

export function idiomaElegido(): Idioma | null {
  const m = new RegExp(`(?:^|; )${COOKIE_IDIOMA}=(\\w+)`).exec(document.cookie)
  return m ? normalizarIdioma(m[1]) : null
}

export function recordarIdioma(idioma: Idioma): void {
  const segura = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${COOKIE_IDIOMA}=${idioma}; path=/; max-age=31536000; SameSite=Lax${segura}`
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
