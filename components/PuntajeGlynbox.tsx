'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Star, X } from 'lucide-react'
import type { NotaGlynbox } from '@/components/ReviewsSection'
import StarDisplay from '@/components/StarDisplay'
import { localeDe, tr, type Idioma } from '@/lib/idioma'

/** Con menos calificaciones que estas no se muestra. Igual que en la app. */
const MINIMO = 5

/**
 * El puntaje de la comunidad en la cabecera de la ficha: logo, estrella y
 * promedio, del tamaño de la línea de datos de arriba. Al tocarlo se abre un
 * detalle con cuántas calificaciones hay y cómo se reparten. Mismo
 * comportamiento que la app (`src/components/detail/PuntajeGlynbox.tsx`).
 *
 * El número viene de `ficha_glynbox` (`notaGlynbox`), que se recalcula cada 6 horas.
 */
export default function PuntajeGlynbox({ nota, titulo, idioma }: { nota: NotaGlynbox | null; titulo: string; idioma: Idioma }) {
  const boton = useRef<HTMLButtonElement>(null)
  const [abierto, setAbierto] = useState(false)
  const cerrar = useCallback(() => {
    setAbierto(false)
    boton.current?.focus()
  }, [])

  if (!nota || nota.count < MINIMO) return null
  const promedio = idioma === 'en' ? nota.avg.toFixed(1) : nota.avg.toFixed(1).replace('.', ',')

  return (
    <>
      <button
        ref={boton}
        type="button"
        onClick={() => setAbierto(true)}
        aria-haspopup="dialog"
        aria-label={tr(idioma, `Puntaje de Glynbox: ${promedio} de 5. Ver detalle`, `Nota do Glynbox: ${promedio} de 5. Ver detalhes`, `Glynbox rating: ${promedio} out of 5. See details`)}
        className="-mt-2 mb-2 -ml-1 flex items-center gap-1.5 rounded px-1 py-1 text-sm text-white hover:text-[#FFFD02] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFD02]"
      >
        <Marca alto={16} />
        <span className="flex items-center gap-1">
          <Star size={14} className="text-yellow-400" fill="currentColor" />
          {promedio}
        </span>
      </button>
      {abierto && createPortal(<Detalle nota={nota} promedio={promedio} titulo={titulo} idioma={idioma} onCerrar={cerrar} />, document.body)}
    </>
  )
}

function Marca({ alto }: { alto: number }) {
  // <img>: es un ícono de 2 KB, no hace falta el optimizador de imágenes.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/marca-glynbox.png" alt="" width={Math.round(alto * 0.86)} height={alto} className="shrink-0 object-contain" style={{ height: alto }} />
}

function Detalle({ nota, promedio, titulo, idioma, onCerrar }: { nota: NotaGlynbox; promedio: string; titulo: string; idioma: Idioma; onCerrar: () => void }) {
  const cerrarBtn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar() }
    document.addEventListener('keydown', tecla)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    cerrarBtn.current?.focus()
    return () => {
      document.removeEventListener('keydown', tecla)
      document.body.style.overflow = overflow
    }
  }, [onCerrar])

  const cantidad = nota.count.toLocaleString(localeDe(idioma))
  const encabezado = tr(idioma, `${titulo} en Glynbox`, `${titulo} no Glynbox`, `${titulo} on Glynbox`)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={encabezado}
      onClick={e => { if (e.target === e.currentTarget) onCerrar() }}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/60"
    >
      <div className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl border border-[#2A2A3A] bg-[#13131A] p-5 pb-8 sm:pb-5">
        <div className="mb-3 flex items-center gap-2">
          <Marca alto={20} />
          <p className="min-w-0 flex-1 truncate font-semibold text-white">{encabezado}</p>
          <button
            ref={cerrarBtn}
            type="button"
            onClick={onCerrar}
            aria-label={tr(idioma, 'Cerrar', 'Fechar', 'Close')}
            className="-mr-2 flex h-9 w-9 items-center justify-center rounded-full text-[#A0A0B0] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFD02]"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex items-center gap-5">
          <div className="text-center">
            <p className="text-5xl font-bold leading-tight text-white">{promedio}</p>
            <div className="flex justify-center">
              <StarDisplay rating={Math.round(nota.avg * 2) / 2} size={15} color="text-[#FFFD02]" />
            </div>
            <p className="mt-2 text-xs text-[#A0A0B0]">
              {tr(idioma, `${cantidad} calificaciones`, `${cantidad} notas`, `${cantidad} ratings`)}
            </p>
          </div>
          <div className="flex-1 space-y-1.5">
            {[5, 4, 3, 2, 1].map(n => {
              const parte = (nota.dist[n] ?? 0) / nota.count
              return (
                <div key={n} className="flex items-center gap-1.5 text-xs text-[#A0A0B0]">
                  <span className="w-2.5 text-center tabular-nums">{n}</span>
                  <Star size={10} fill="currentColor" aria-hidden="true" />
                  <div className="h-[7px] flex-1 overflow-hidden rounded-full bg-[#2A2A3A]">
                    {/* Las que tienen alguna se ven siempre, aunque sean menos del 1%. */}
                    <div className="h-full rounded-full bg-[#FFFD02]" style={{ width: `${parte > 0 ? Math.max(1.5, parte * 100) : 0}%` }} />
                  </div>
                  <span className="w-8 text-right text-[11px] tabular-nums">{parte > 0 && parte < 0.01 ? '<1' : Math.round(parte * 100)}%</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
