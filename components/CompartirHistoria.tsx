'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { track } from '@/lib/analytics'
import { useTr } from '@/components/useIdioma'
import { marcarLink, type TipoCompartido } from '@/lib/compartir-datos'
import { quienComparte, tocoCompartir } from '@/lib/compartir'

/**
 * El botón de las historias de compartir (calificación, lista y top 5): pide
 * la imagen a `/api/share/...` con la sesión (es del mismo sitio, así que va
 * la cookie) y abre el menú de compartir del navegador con la imagen. Donde
 * el navegador no deja compartir archivos (casi todas las computadoras), la
 * descarga.
 *
 * El texto lleva el link a la descarga con `?src=compartir`, igual que en la
 * app (`LINK_COMPARTIR` en `lib/share.ts` de glynbox-mobile).
 */

export const LINK_COMPARTIR = 'https://www.glynbox.com/descargar?src=compartir'

type Que = 'calificacion' | 'lista' | 'top5' | 'que_veo_hoy' | 'guia'
type Desde = 'ficha' | 'lista' | 'perfil' | 'que_veo_hoy' | 'guia'

const TIPO: Record<Que, TipoCompartido> = {
  calificacion: 'calificacion', lista: 'lista', top5: 'top3', que_veo_hoy: 'que_veo_hoy', guia: 'guia',
}

interface Props {
  que: Que
  /** El id de lo que se comparte (en calificación y ¿Qué veo hoy?, `movie/603`). */
  contenido: string
  desde: Desde
  imagen: string
  mensaje: string
  etiqueta: string
  /**
   * Un link para copiar al tocar, con el aviso para pegarlo con el sticker de
   * enlace de la historia (Instagram no deja precargarlo). Lo usan las guías.
   */
  copiar?: string
  className?: string
}

export default function CompartirHistoria({ que, contenido, desde, imagen, mensaje, etiqueta, copiar, className }: Props) {
  const [armando, setArmando] = useState(false)
  const t = useTr()
  // De antes del toque: copiar el link tiene que ser apenas se toca.
  const quien = useRef<string | null>(null)
  useEffect(() => { void quienComparte().then(id => { quien.current = id }) }, [])

  async function compartir() {
    if (armando) return
    setArmando(true)
    track('compartir_abierto', { que, desde })
    const toque = tocoCompartir(TIPO[que], contenido, quien.current)
    // Antes de bajar la imagen: el portapapeles pide que sea apenas se tocó.
    if (copiar) {
      try {
        await navigator.clipboard.writeText(marcarLink(copiar, 'link', quien.current))
        toque.eligio('link')
        toast.success(t('Link copiado: pegalo en la historia con el sticker de enlace', 'Link copiado: cole no story com a figurinha de link', 'Link copied: paste it into your story with the link sticker'))
      } catch { /* sin permiso: se comparte igual */ }
    }
    try {
      const res = await fetch(imagen, { cache: 'no-store' })
      if (!res.ok) throw new Error(`Imagen: ${res.status}`)
      // PNG o JPEG (`?jpg=1`): el nombre del archivo, según lo que vino.
      const blob = await res.blob()
      const jpeg = blob.type === 'image/jpeg'
      const archivo = new File([blob], `glynbox-${que}.${jpeg ? 'jpg' : 'png'}`, { type: jpeg ? 'image/jpeg' : 'image/png' })
      const texto = `${mensaje} ${marcarLink(t(LINK_COMPARTIR, LINK_COMPARTIR.replace('/descargar', '/pt/descargar'), LINK_COMPARTIR.replace('/descargar', '/en/descargar')), 'menu', quien.current)}`

      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [archivo] })) {
        try {
          await navigator.share({ files: [archivo], text: texto })
          track('compartir_hecho', { que, desde, metodo: 'menu' })
          toque.eligio('menu')
        } catch { /* cerró el menú */ }
        return
      }

      const url = URL.createObjectURL(archivo)
      const a = document.createElement('a')
      a.href = url
      a.download = archivo.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      track('compartir_hecho', { que, desde, metodo: 'descarga' })
      toque.eligio('descarga')
      toast.success(t('Imagen descargada: subila a tu historia', 'Imagem baixada: poste no seu story', 'Image downloaded: post it to your story'))
    } catch (err) {
      console.error('[CompartirHistoria]', err)
      toast.error(t('No se pudo armar la imagen. Probá de nuevo.', 'Não foi possível gerar a imagem. Tente de novo.', "Couldn't create the image. Please try again."))
    } finally {
      setArmando(false)
    }
  }

  return (
    <button
      type="button"
      onClick={() => void compartir()}
      disabled={armando}
      className={className ?? 'inline-flex items-center gap-1.5 text-xs font-semibold text-[#FFFD02] hover:underline disabled:opacity-50'}
    >
      {armando ? <Loader2 size={14} className="animate-spin" /> : <Share2 size={14} />}
      {etiqueta}
    </button>
  )
}
