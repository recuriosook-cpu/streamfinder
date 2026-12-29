import type { Metadata } from 'next'
import FichaPelicula, { metadataPelicula } from '@/app/movie/[id]/ficha'

/**
 * La ficha de una película en portugués de Brasil: la misma que `/movie/[id]`
 * (`app/movie/[id]/ficha.tsx`) con `idioma="pt"`. Sin ISR: se cachea en la CDN
 * como la de castellano (`next.config.ts`).
 */

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataPelicula((await params).id, 'pt')
}

export default async function MoviePagePt({ params }: Props) {
  return <FichaPelicula rawId={(await params).id} idioma="pt" />
}
