'use client'

import type { ComponentProps } from 'react'
import Link from 'next/link'
import { useIdioma } from './useIdioma'
import { conIdioma } from '@/lib/idioma'

/**
 * Los links a `/auth`, `/en/auth` y `/pt/auth` no se precargan: los botones del
 * menú están en todas las páginas, y cada visita desde una computadora hacía 7
 * pedidos a esa página aunque nadie los tocara.
 */
const ES_AUTH = /^(?:\/(?:en|pt))?\/auth(?:[?#]|$)/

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
  const ruta = typeof destino === 'string' ? destino : destino.pathname ?? ''
  return <Link href={destino} {...(ES_AUTH.test(ruta) && { prefetch: false })} {...resto} />
}
