'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import { idiomaElegido } from '@/lib/idioma-elegido'
import { useIdioma } from './useIdioma'

const CLAVE = 'glynbox_idioma_cuenta'

/**
 * Dos cosas que dependen del idioma de la página y no puede hacer el servidor:
 *
 *   1. El `lang` del documento: el layout raíz es uno solo y manda `es`.
 *   2. Guardar el idioma en la cuenta (`profiles.idioma` y
 *      `user_metadata.idioma`), que es el de las notificaciones y los mails. Lo
 *      elegido a mano se guarda siempre; usar el sitio en portugués sin haber
 *      elegido, sólo si la cuenta todavía no tiene idioma (la app también lo
 *      guarda, y lo que dijo la app vale más). Entrar al sitio en castellano o
 *      en inglés sin elegir no cambia nada, como siempre.
 */
export function SincronizarIdioma() {
  const idioma = useIdioma()

  useEffect(() => {
    document.documentElement.lang = idioma === 'pt' ? 'pt-BR' : idioma
  }, [idioma])

  useEffect(() => {
    const elegido = idiomaElegido()
    if (!elegido && idioma !== 'pt') return
    const aGuardar = elegido ?? 'pt'

    void (async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const marca = `${session.user.id}:${aGuardar}:${elegido ? 'elegido' : 'solo'}`
      try { if (localStorage.getItem(CLAVE) === marca) return } catch { /* sin storage: se guarda de nuevo */ }

      const { data: perfil, error } = await supabase.from('profiles').select('idioma').eq('id', session.user.id).maybeSingle()
      if (error || !perfil) return
      if (perfil.idioma !== aGuardar && (elegido || !perfil.idioma)) {
        const { error: e } = await supabase.from('profiles').update({ idioma: aGuardar }).eq('id', session.user.id)
        if (e) return
        // Para los mails de la cuenta (supabase-mails/): cambiar la contraseña.
        await supabase.auth.updateUser({ data: { idioma: aGuardar } })
      }
      try { localStorage.setItem(CLAVE, marca) } catch { /* sin storage */ }
    })().catch(() => {})
  }, [idioma])

  return null
}
