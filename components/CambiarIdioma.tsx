'use client'

import { useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { Languages } from 'lucide-react'
import { idiomaDeRuta, normalizarIdioma, rutaEn, type Idioma } from '@/lib/idioma'
import { idiomaDeCuenta, idiomaElegido, recordarIdioma } from '@/lib/idioma-elegido'

const sinSuscripcion = () => () => {}

const NOMBRES: Record<Idioma, string> = { es: 'Español', en: 'English', pt: 'Português' }
const LANG: Record<Idioma, string> = { es: 'es', en: 'en', pt: 'pt-BR' }
const TODOS: Idioma[] = ['es', 'en', 'pt']

/** El idioma que prefiere el navegador (el primero de la lista), si no se eligió uno ni lo dice la cuenta. */
function idiomaSugerido(): Idioma | null {
  try {
    if (idiomaElegido() || idiomaDeCuenta()) return null
    return normalizarIdioma(navigator.languages?.[0] ?? navigator.language)
  } catch {
    return null
  }
}

const AVISO: Record<Idioma, { texto: string; boton: string }> = {
  es: { texto: 'Esta página también está en castellano.', boton: 'Leer en castellano →' },
  en: { texto: 'This page is also available in English.', boton: 'Read in English →' },
  pt: { texto: 'Esta página também está em português.', boton: 'Ler em português →' },
}

/**
 * Un link a esta misma página en otro idioma. Guarda la elección (cookie), así
 * quien tiene el navegador en portugués y elige castellano no vuelve al
 * portugués. Es un `<a>` y no un `Link`: carga la página de nuevo, con la
 * elección ya guardada. `onAuxClick` es el clic del medio (otra pestaña).
 */
function AOtroIdioma({ a, href, className, children }: {
  a: Idioma
  href: string
  className: string
  children: React.ReactNode
}) {
  // Con lo que haya en la dirección (`?q=` en la búsqueda), que en el servidor no se sabe.
  const elegir = (e: React.MouseEvent<HTMLAnchorElement>) => {
    recordarIdioma(a)
    e.currentTarget.href = href + window.location.search + window.location.hash
  }
  return (
    <a href={href} hrefLang={LANG[a]} lang={LANG[a]} onClick={elegir} onAuxClick={elegir} className={className}>
      {children}
    </a>
  )
}

/** Los otros idiomas en que está la página actual, con su ruta. */
function useOtros(): { a: Idioma; href: string }[] {
  const ruta = usePathname() ?? '/'
  const actual = idiomaDeRuta(ruta)
  return TODOS.filter(a => a !== actual).flatMap(a => {
    const href = rutaEn(a, ruta)
    return href ? [{ a, href }] : []
  })
}

/**
 * Los enlaces chicos de la ficha a sus versiones en los otros idiomas.
 *
 * Si se llegó por un link a un idioma que no es el del navegador, sale en su
 * lugar un aviso más visible (en las direcciones sin idioma ya redirige el
 * servidor, ver `next.config.ts`). Se decide en el navegador, después de
 * cargar: el HTML (el mismo para todos, cacheado en la CDN) no lo trae.
 */
export default function CambiarIdioma() {
  const otros = useOtros()
  const sugerido = useSyncExternalStore(sinSuscripcion, idiomaSugerido, () => null)
  const sugerencia = otros.find(o => o.a === sugerido)

  if (sugerencia) {
    return (
      <AOtroIdioma
        {...sugerencia}
        className="mb-4 flex items-center gap-2 rounded-xl border border-[#FFFD02]/30 bg-[#FFFD02]/10 px-4 py-2.5 text-sm text-white hover:border-[#FFFD02]/60 transition-colors"
      >
        <Languages size={16} className="shrink-0 text-[#FFFD02]" aria-hidden="true" />
        <span className="flex-1">{AVISO[sugerencia.a].texto}</span>
        <span className="shrink-0 font-semibold text-[#FFFD02]">{AVISO[sugerencia.a].boton}</span>
      </AOtroIdioma>
    )
  }

  return (
    <p className="-mt-2 mb-3 flex items-center gap-3 text-xs">
      {otros.map((o, i) => (
        <AOtroIdioma key={o.a} {...o} className="inline-flex items-center gap-1 text-[#A0A0B0] hover:text-white transition-colors">
          {i === 0 && <Languages size={12} aria-hidden="true" />}
          {NOMBRES[o.a]}
        </AOtroIdioma>
      ))}
    </p>
  )
}

/** El selector del pie, en todas las páginas: el idioma actual y en cuáles más está la página. */
export function SelectorIdioma() {
  const actual = idiomaDeRuta(usePathname())
  const otros = useOtros()
  if (otros.length === 0) return null
  return (
    <p className="mb-4 flex items-center justify-center gap-4 text-xs text-[#A0A0B0]">
      <Languages size={14} aria-hidden="true" />
      {TODOS.map(a => {
        if (a === actual) return <span key={a} lang={LANG[a]} aria-current="true" className="font-semibold text-white">{NOMBRES[a]}</span>
        const otro = otros.find(o => o.a === a)
        return otro && (
          <AOtroIdioma key={a} {...otro} className="hover:text-white transition-colors">{NOMBRES[a]}</AOtroIdioma>
        )
      })}
    </p>
  )
}
