'use client'

import { useCallback } from 'react'
import { usePathname } from 'next/navigation'
import { idiomaDeRuta, tr, type Idioma } from '@/lib/idioma'

/**
 * El idioma de la página según la URL: inglés bajo `/en/`, portugués bajo
 * `/pt/` y castellano en todo lo demás. Sirve también en lo que va en el layout
 * (el menú, el pie, el aviso de la app), que no recibe props de la página. Ver
 * `lib/idioma.ts`.
 */
export function useIdioma(): Idioma {
  return idiomaDeRuta(usePathname())
}

/**
 * `const t = useTr()` y después `t('Guardar', 'Salvar')`: el texto en el idioma
 * de la página (castellano, portugués y, si hace falta, inglés). Ver `tr`.
 */
export function useTr() {
  const idioma = useIdioma()
  return useCallback(<T,>(es: T, pt: T, en?: T): T => tr(idioma, es, pt, en), [idioma])
}
