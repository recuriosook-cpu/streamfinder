'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import { idiomaDeRuta, normalizarIdioma, rutaEn, type Idioma } from '@/lib/idioma'
import { idiomaElegido, recordarIdiomaDeCuenta } from '@/lib/idioma-elegido'
import { useIdioma } from './useIdioma'

const CLAVE = 'glynbox_idioma_cuenta'
/** La cuenta cuyo idioma ya se leyó en esta pestaña: se lee una vez por visita. */
const CLAVE_LEIDO = 'glynbox_idioma_leido'
/** Mientras se entra o se arma la cuenta no se cambia de página: queda para la siguiente. */
const NO_INTERRUMPIR = /^(?:\/(?:pt|en))?\/(?:auth|onboarding)(?:\/|$)/

/** Lo elegido a mano se guarda en la cuenta. */
async function guardarElegido(userId: string, elegido: Idioma) {
  const marca = `${userId}:${elegido}:elegido`
  try { if (localStorage.getItem(CLAVE) === marca) return } catch { /* sin storage: se guarda de nuevo */ }
  if (!(await guardarEnCuenta(userId, elegido, true))) return
  try { localStorage.setItem(CLAVE, marca) } catch { /* sin storage */ }
}

/** `false` si no se pudo leer o guardar. Con `pisar` en `false`, sólo si la cuenta no tiene idioma. */
async function guardarEnCuenta(userId: string, idioma: Idioma, pisar: boolean): Promise<boolean> {
  const supabase = createClient()
  const { data: perfil, error } = await supabase.from('profiles').select('idioma').eq('id', userId).maybeSingle()
  if (error || !perfil) return false
  if (perfil.idioma === idioma || (perfil.idioma && !pisar)) return true
  const { error: e } = await supabase.from('profiles').update({ idioma }).eq('id', userId)
  if (e) return false
  // Para los mails de la cuenta (supabase-mails/): cambiar la contraseña.
  await supabase.auth.updateUser({ data: { idioma } })
  return true
}

/** El idioma guardado en la cuenta: queda en la cookie y, si la página está en otro, se pasa a ése. */
async function usarElDeLaCuenta(userId: string) {
  try { if (sessionStorage.getItem(CLAVE_LEIDO) === userId) return } catch { /* sin storage: se lee de nuevo */ }
  const { data: perfil, error } = await createClient().from('profiles').select('idioma').eq('id', userId).maybeSingle()
  // Sin fila todavía (cuenta recién creada) o sin red: se prueba en la próxima carga.
  if (error || !perfil) return
  try { sessionStorage.setItem(CLAVE_LEIDO, userId) } catch { /* sin storage */ }
  // Pudo elegir uno a mano mientras se leía.
  if (idiomaElegido()) return

  const { pathname, search, hash } = window.location
  const actual = idiomaDeRuta(pathname)
  if (!perfil.idioma) {
    recordarIdiomaDeCuenta(null)
    // Usa el sitio en portugués o en inglés porque su navegador está en ese
    // idioma (no por haber abierto un link): sirve para las notificaciones y los mails.
    const delNavegador = normalizarIdioma(navigator.languages?.[0] ?? navigator.language)
    if (actual !== 'es' && actual === delNavegador) await guardarEnCuenta(userId, actual, false)
    return
  }

  const deCuenta = normalizarIdioma(perfil.idioma)
  recordarIdiomaDeCuenta(deCuenta)
  if (deCuenta === actual || NO_INTERRUMPIR.test(pathname)) return
  const destino = rutaEn(deCuenta, pathname)
  if (destino && destino !== pathname) window.location.replace(destino + search + hash)
}

/**
 * Lo del idioma que no puede hacer el servidor:
 *
 *   1. El `lang` del documento: el layout raíz es uno solo y manda `es`.
 *   2. Unir el idioma del sitio con el de la cuenta (`profiles.idioma`, que es
 *      también el de las notificaciones y los mails, y lo guarda además la app).
 *      Lo elegido a mano en la web se guarda en la cuenta; sin nada elegido, la
 *      web usa el de la cuenta, y queda en una cookie para que desde ahí
 *      redirija el servidor (`next.config.ts`). Al cerrar sesión se olvida.
 */
export function SincronizarIdioma() {
  const idioma = useIdioma()

  useEffect(() => {
    document.documentElement.lang = idioma === 'pt' ? 'pt-BR' : idioma
  }, [idioma])

  useEffect(() => {
    const revisar = async (userId: string | null) => {
      if (!userId) {
        recordarIdiomaDeCuenta(null)
        try { sessionStorage.removeItem(CLAVE_LEIDO) } catch { /* sin storage */ }
        return
      }
      const elegido = idiomaElegido()
      await (elegido ? guardarElegido(userId, elegido) : usarElDeLaCuenta(userId))
    }
    // Avisa también al montar (INITIAL_SESSION). El `setTimeout` es porque
    // Supabase se traba si se lo llama desde adentro de este aviso.
    const { data: { subscription } } = createClient().auth.onAuthStateChange((evento, session) => {
      if (evento !== 'INITIAL_SESSION' && evento !== 'SIGNED_IN' && evento !== 'SIGNED_OUT') return
      const userId = session?.user.id ?? null
      setTimeout(() => { revisar(userId).catch(() => {}) }, 0)
    })
    return () => subscription.unsubscribe()
  }, [])

  return null
}
