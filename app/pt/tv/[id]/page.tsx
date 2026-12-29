import type { Metadata } from 'next'
import FichaSerie, { metadataSerie } from '@/app/tv/[id]/ficha'

/**
 * La ficha de una serie en portugués de Brasil: la misma que `/tv/[id]`
 * (`app/tv/[id]/ficha.tsx`) con `idioma="pt"`. Sin ISR: se cachea en la CDN
 * como la de castellano (`next.config.ts`).
 */

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataSerie((await params).id, 'pt')
}

export default async function TVPagePt({ params }: Props) {
  return <FichaSerie rawId={(await params).id} idioma="pt" />
}
