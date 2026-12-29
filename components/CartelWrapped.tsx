'use client'

import { useEffect, useState } from 'react'
import Link from '@/components/Enlace'
import { ChevronRight } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { rutaWrapped, wrappedAbierto } from '@/lib/wrapped'
import { useTr } from '@/components/useIdioma'

/**
 * "Tu 2026 en Glynbox": el cartel de arriba del inicio que abre el Wrapped
 * del usuario. Sólo desde que abre (`WRAPPED_ABRE`, el 1/12) hasta fin de
 * año, y sólo si tiene Wrapped: `mi_wrapped` devuelve su @ o NULL (mismas
 * condiciones que la página; supabase-wrapped-para-todos-2026-11.sql).
 */
export default function CartelWrapped({ userId }: { userId: string | null | undefined }) {
  const t = useTr()
  const [cartel, setCartel] = useState<{ usuario: string; anio: number } | null>(null)

  useEffect(() => {
    // El año de Buenos Aires (UTC−3).
    const anio = new Date(Date.now() - 3 * 60 * 60 * 1000).getUTCFullYear()
    if (!userId || !wrappedAbierto(anio)) return
    let vivo = true
    createClient()
      .rpc('mi_wrapped', { p_anio: anio })
      .then(({ data, error }) => {
        if (!vivo) return
        if (error) console.error('[cartel-wrapped]', error.message)
        else if (typeof data === 'string' && data) setCartel({ usuario: data, anio })
      })
    return () => { vivo = false }
  }, [userId])

  if (!userId || !cartel) return null
  const { usuario, anio } = cartel

  return (
    <div className="max-w-7xl mx-auto px-4 pt-4">
      <Link
        href={rutaWrapped('es', usuario, anio)}
        className="group flex items-center gap-4 rounded-2xl px-5 py-4 sm:py-5 text-black shadow-lg transition-transform hover:scale-[1.01] active:scale-[0.99]"
        style={{ background: 'linear-gradient(135deg, #FFFD02 0%, #FFB800 100%)' }}
      >
        <span className="text-3xl sm:text-4xl shrink-0" aria-hidden>🎬</span>
        <span className="flex-1 min-w-0">
          <span className="block text-lg sm:text-2xl font-extrabold leading-tight">{t(<>Tu {anio} en Glynbox</>, <>Seu {anio} no Glynbox</>, <>Your {anio} on Glynbox</>)}</span>
          <span className="block text-sm sm:text-base font-medium opacity-80">{t('Mirá tu resumen', 'Veja seu resumo', 'See your year in review')}</span>
        </span>
        <ChevronRight size={28} className="shrink-0 transition-transform group-hover:translate-x-1" />
      </Link>
    </div>
  )
}
