'use client'

import { Share2 } from 'lucide-react'
import ShareDropdown from '@/components/ShareDropdown'
import { noticiaImagePath, SHARE_ORIGIN } from '@/lib/share-urls'

/** Compartir una noticia: el menú de siempre, con su imagen para historia y para publicación. */
export default function CompartirNoticia({ slug, titulo, pregunta, version }: { slug: string; titulo: string; pregunta: string; version: string }) {
  return (
    <ShareDropdown
      tipo="noticia"
      contenido={slug}
      url={`${SHARE_ORIGIN}/noticias/${slug}`}
      whatsappText={link => `*${titulo}*\n${pregunta}\n👉 ${link}`}
      tweetText={titulo}
      shareText={titulo}
      image={{
        historia: noticiaImagePath(slug, 'historia', version),
        publicacion: noticiaImagePath(slug, 'publicacion', version),
        nombre: 'glynbox-noticia',
      }}
      triggerClassName="inline-flex items-center gap-2 rounded-full bg-[#FFFD02] px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-[#E5EB00]"
      trigger={<><Share2 size={16} /> Compartir</>}
    />
  )
}
