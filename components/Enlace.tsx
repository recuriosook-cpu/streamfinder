'use client'

import type { ComponentProps } from 'react'
import Link from 'next/link'
import { useIdioma } from './useIdioma'
import { conIdioma } from '@/lib/idioma'

/**
 * El `Link` de Next, con el idioma de la página: en `/pt/...` y `/en/...` los
 * links a otras páginas del sitio llevan `/pt` o `/en` adelante. En castellano
 * es el `Link` de siempre. Usar éste en vez de `next/link` en todo lo que no sea
 * `/admin`; los `href` se escriben siempre sin idioma (`/comunidad`).
 */
export default function Enlace({ href, ...resto }: ComponentProps<typeof Link>) {
  const idioma = useIdioma()
  const destino = typeof href === 'string'
    ? conIdioma(idioma, href)
    : href.pathname ? { ...href, pathname: conIdioma(idioma, href.pathname) } : href
  return <Link href={destino} {...resto} />
}
