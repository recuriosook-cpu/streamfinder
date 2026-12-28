'use client'

import { track } from '@/lib/analytics'
import { createClient } from '@/lib/supabase'
import { leerMarca, type Red, type TipoCompartido } from '@/lib/compartir-datos'

/**
 * El registro de los compartidos, del lado del navegador. Viaja con `track()`,
 * en el mismo lote que el resto, pero `/api/track` no lo guarda en
 * `analytics_events` sino en sus tablas (supabase-compartidos-2026-12-28.sql).
 */

/** Quién tiene la sesión iniciada, leído de la cookie (sin ir a la red). */
export async function quienComparte(): Promise<string | null> {
  try {
    const { data } = await createClient().auth.getSession()
    return data.session?.user?.id ?? null
  } catch {
    return null
  }
}

export interface Toque {
  /** Eligió por dónde. Se puede llamar más de una vez: sigue siendo un toque. */
  eligio: (red: Red) => void
}

/** Un toque en "Compartir". `contenido` es el id de lo que se comparte. */
export function tocoCompartir(tipo: TipoCompartido, contenido: string | null, quien: string | null): Toque {
  let id: string | null = null
  try { id = crypto.randomUUID() } catch { /* navegador viejo: no se mide */ }
  const mandar = (red?: Red) => {
    if (id) track('compartido', { id, tipo, contenido, quien, ...(red && { red }) })
  }
  mandar()
  return { eligio: mandar }
}

let leida = false

/**
 * Si esta carga vino de un link compartido, registra la visita y saca la marca
 * de la barra de direcciones: si no, quien copie el link de ahí lo volvería a
 * compartir a nombre de otro. Lo llama `PageViewTracker`, una vez por carga.
 */
export function registrarLlegada(): void {
  if (leida) return
  leida = true
  try {
    const marca = leerMarca(window.location.search)
    if (!marca) return
    track('compartido_visita', { red: marca.red, de: marca.de })
    // Después de los efectos de la página: ahí el router de Next ya escucha
    // `replaceState`, y quien lea la querystring al montar ya la leyó.
    setTimeout(() => {
      try {
        const url = new URL(window.location.href)
        url.searchParams.delete('s')
        url.searchParams.delete('u')
        window.history.replaceState(null, '', url.pathname + url.search + url.hash)
      } catch { /* queda la marca a la vista, nada más */ }
    }, 0)
  } catch { /* nunca romper por medición */ }
}
