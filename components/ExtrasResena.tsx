import { Eye } from 'lucide-react'
import { tr, type Idioma } from '@/lib/idioma'
import { textoLecturas } from '@/lib/lecturas'

/** "👁 120 lecturas", al lado de los me gusta. Sin lecturas no muestra nada. */
export function Lecturas({ cantidad, idioma = 'es', size = 13, className = 'text-xs' }: {
  cantidad: number; idioma?: Idioma; size?: number; className?: string
}) {
  if (cantidad <= 0) return null
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium text-[#A0A0B0] whitespace-nowrap ${className}`}>
      <Eye size={size} aria-hidden />
      {textoLecturas(cantidad, idioma)}
    </span>
  )
}

export function EtiquetaDestacada({ idioma = 'es', className = '' }: { idioma?: Idioma; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-bold rounded-full px-2.5 py-1 border border-[#FFFD02]/50 bg-[#FFFD02]/10 text-[#FFFD02] ${className}`}>
      ⭐ {tr(idioma, 'Reseña destacada', 'Resenha em destaque', 'Featured review')}
    </span>
  )
}
