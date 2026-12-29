'use client'

import { usePathname } from 'next/navigation'
import { sinIdioma } from '@/lib/idioma'

/**
 * Decide si el armazón del sitio —navbar, pie, aviso de la app— se monta.
 *
 * Las rutas de abajo se dibujan solas, de borde a borde, y el navbar del sitio
 * sobra o directamente estorba:
 *
 *   - `/admin` tiene su propia barra lateral.
 *   - `/descargar` es la landing de campañas: una sola pantalla, sin scroll y
 *     con un solo botón. Un menú ahí sólo ofrece maneras de irse. Además, como
 *     `AvisoAppGate` también está envuelto en este componente, apagarlo acá
 *     evita que el aviso de la app tape la única página que ya no habla de
 *     otra cosa.
 *   - `/ruleta` es una pantalla vertical para el celular y para grabar
 *     videos: lleva su propio logo arriba.
 */
const RUTAS_SIN_ARMAZON = ['/admin', '/descargar', '/ruleta']

export function ConditionalShell({ children }: { children: React.ReactNode }) {
  const pathname = sinIdioma(usePathname() ?? '')
  if (RUTAS_SIN_ARMAZON.some(ruta => pathname.startsWith(ruta))) return null
  return <>{children}</>
}
