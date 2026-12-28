'use client'

import type { ReactNode } from 'react'
import { quienComparte, tocoCompartir } from '@/lib/compartir'

/** El link que baja la historia del Wrapped, contado como un compartido. */
export default function DescargarHistoria({ href, archivo, contenido, className, children }: {
  href: string; archivo: string; contenido: string; className: string; children: ReactNode
}) {
  return (
    <a
      href={href}
      download={archivo}
      className={className}
      onClick={() => void quienComparte().then(id => tocoCompartir('wrapped', contenido, id).eligio('descarga'))}
    >
      {children}
    </a>
  )
}
