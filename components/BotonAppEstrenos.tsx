'use client'

import { useSyncExternalStore } from 'react'
import { useIdioma } from '@/components/useIdioma'
import { conIdioma } from '@/lib/idioma'
import { isRunningInApp } from '@/lib/app-mode'
import { track } from '@/lib/analytics'

/**
 * "Bajar la app" de las páginas de `/estrenos`. Lleva a /descargar con
 * `src=estrenos`, así las tiendas cuentan de dónde vino, y deja
 * `estrenos_app_click` para el bloque de /admin/metricas. Dentro de la app (o
 * la PWA instalada) no se muestra.
 */
const noHayASuscribirse = () => () => {}

export default function BotonAppEstrenos({ texto, detalle, lugar }: { texto: string; detalle: string; lugar: 'arriba' | 'abajo' }) {
  const idioma = useIdioma()
  // En el servidor no se sabe: se muestra, y se saca al hidratar si es la app.
  const enApp = useSyncExternalStore(noHayASuscribirse, isRunningInApp, () => false)
  if (enApp) return null
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[#FFFD02]/30 bg-[#13131A] p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-zinc-300">{detalle}</p>
      <a
        href={conIdioma(idioma, '/descargar?src=estrenos')}
        onClick={() => track('estrenos_app_click', { lugar })}
        className="shrink-0 rounded-full bg-[#FFFD02] px-6 py-3 text-center text-sm font-bold text-black transition-opacity hover:opacity-90"
      >
        {texto}
      </a>
    </div>
  )
}
