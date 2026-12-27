'use client'

import { useCallback, useEffect, useRef } from 'react'
import { track } from '@/lib/analytics'

/**
 * Lecturas de reseñas, del lado del navegador: avisa cuándo una reseña estuvo
 * de verdad en pantalla (la mitad de la tarjeta, o la mitad de la pantalla si es
 * más alta, durante un segundo).
 *
 * Viaja como un evento más de `track()`, así que no suma pedidos: sale en el
 * mismo lote. `/api/track` no lo guarda en `analytics_events`; se lo pasa a
 * `registrar_lecturas` (supabase-resenas-lecturas-2026-12.sql), que es quien
 * decide que cuente una vez por persona y por día y nunca para el autor.
 */

const SEGUNDO_MS = 1000
/** Las que se ven juntas (tres tarjetas del inicio) salen en un solo evento. */
const JUNTAR_MS = 1500

/** Lo ya avisado en esta carga. La base igual no repite; esto ahorra mandarlo. */
const avisadas = new Set<string>()
let pendientes: string[] = []
let temporizador: ReturnType<typeof setTimeout> | null = null

function avisar(id: string): void {
  if (avisadas.has(id)) return
  avisadas.add(id)
  pendientes.push(id)
  // Ids de 36 caracteres: 12 entran en el tope de 500 de cada prop.
  if (pendientes.length >= 12) { mandar(); return }
  temporizador ??= setTimeout(mandar, JUNTAR_MS)
}

function mandar(): void {
  if (temporizador) { clearTimeout(temporizador); temporizador = null }
  if (pendientes.length === 0) return
  const ids = pendientes.join(',')
  pendientes = []
  track('resena_leida', { ids })
}

/**
 * Ref para la tarjeta de una reseña. Con `id` en `null` no mide nada (la
 * propia, una sin texto).
 */
export function useLectura(id: string | null): (el: HTMLElement | null) => void {
  const limpiar = useRef<(() => void) | null>(null)

  const ref = useCallback((el: HTMLElement | null) => {
    limpiar.current?.()
    limpiar.current = null
    if (!el || !id || avisadas.has(id) || typeof IntersectionObserver === 'undefined') return

    let espera: ReturnType<typeof setTimeout> | null = null
    const cancelar = () => { if (espera) { clearTimeout(espera); espera = null } }
    const obs = new IntersectionObserver(([e]) => {
      const alto = e.rootBounds?.height ?? window.innerHeight
      const visible = e.isIntersecting &&
        (e.intersectionRatio >= 0.5 || e.intersectionRect.height >= alto * 0.5)
      if (!visible) { cancelar(); return }
      espera ??= setTimeout(() => {
        espera = null
        if (document.visibilityState !== 'visible') return
        avisar(id)
        obs.disconnect()
      }, SEGUNDO_MS)
    }, { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] })
    obs.observe(el)
    limpiar.current = () => { cancelar(); obs.disconnect() }
  }, [id])

  useEffect(() => () => { limpiar.current?.(); limpiar.current = null }, [])
  return ref
}
