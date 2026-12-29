'use client'

import { useMemo } from 'react'
import { useRouter as useRouterDeNext } from 'next/navigation'
import { useIdioma } from './useIdioma'
import { conIdioma } from '@/lib/idioma'

/**
 * El `useRouter` de Next, con el idioma de la página: en `/pt/...`,
 * `push('/auth')` va a `/pt/auth`. Lo mismo que `components/Enlace.tsx`.
 */
export function useRouter(): ReturnType<typeof useRouterDeNext> {
  const router = useRouterDeNext()
  const idioma = useIdioma()
  return useMemo(() => idioma === 'es' ? router : {
    ...router,
    push: (href, opciones) => router.push(conIdioma(idioma, href), opciones),
    replace: (href, opciones) => router.replace(conIdioma(idioma, href), opciones),
    prefetch: (href, opciones) => router.prefetch(conIdioma(idioma, href), opciones),
  }, [router, idioma])
}
