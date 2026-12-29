'use client'

import { Share2 } from 'lucide-react'
import ShareDropdown from '@/components/ShareDropdown'
import { mediaImagePath } from '@/lib/share-urls'
import { useIdioma, useTr } from '@/components/useIdioma'
import { rutaFicha } from '@/lib/idioma'
import { decimal } from '@/lib/decimal'

// Con www: es el dominio que abre la app en iPhone (ver public/.well-known).
const BASE = 'https://www.glynbox.com'

interface Props {
  mediaId: number
  mediaType: 'movie' | 'tv'
  title: string
  year?: string | null
  score?: number | null
}

export default function MediaShareButton({ mediaId, mediaType, title, year, score }: Props) {
  const idioma = useIdioma()
  const t     = useTr()
  // Sin `/pt`: esos links no abren la app. A quien entra de Brasil o Portugal la web lo pasa sola al portugués.
  const url   = `${BASE}${rutaFicha(idioma === 'pt' ? 'es' : idioma, mediaType, mediaId)}`
  const label = year ? `"${title}" (${year})` : `"${title}"`
  const stars = score ? `⭐ ${decimal(score, idioma, 1)}/10` : ''

  const whatsappText = (link: string) => t(
    `Te recomiendo ${label} en Glynbox 🎬\n${stars}\n👉 ${link}`,
    `Recomendo ${label} no Glynbox 🎬\n${stars}\n👉 ${link}`,
    `I recommend ${label} on Glynbox 🎬\n${stars}\n👉 ${link}`,
  )
  const tweetText = t(
    `Acabo de ver ${label} 🎬 ${stars} #Glynbox`,
    `Acabei de ver ${label} 🎬 ${stars} #Glynbox`,
    `Just watched ${label} 🎬 ${stars} #Glynbox`,
  )

  return (
    <ShareDropdown
      tipo={mediaType === 'tv' ? 'serie' : 'pelicula'}
      contenido={String(mediaId)}
      url={url}
      whatsappText={whatsappText}
      tweetText={tweetText}
      shareText={t(`Te recomiendo ${label} en Glynbox`, `Recomendo ${label} no Glynbox`, `I recommend ${label} on Glynbox`)}
      image={{ historia: mediaImagePath(mediaType, mediaId, 'historia', idioma), nombre: 'glynbox' }}
      align="left"
      trigger={
        <span className="flex items-center justify-center sm:justify-start gap-2 px-4 py-2 rounded-lg font-medium bg-zinc-700 hover:bg-zinc-600 text-white transition-colors w-full sm:w-auto">
          <Share2 size={18} />
          {t('Compartir', 'Compartilhar', 'Share')}
        </span>
      }
    />
  )
}
