import type { Metadata } from 'next'
import FichaTemporada, { metadataTemporada } from '@/app/tv/[id]/temporada/[n]/ficha'

/**
 * Una temporada en portugués de Brasil: la misma que `/tv/[id]/temporada/[n]`
 * (`app/tv/[id]/temporada/[n]/ficha.tsx`) con `idioma="pt"`. Sin ISR: se cachea en la CDN
 * como la de castellano (`next.config.ts`).
 */

interface Props {
  params: Promise<{ id: string; n: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataTemporada(await params, 'pt')
}

export default async function SeasonPagePt({ params }: Props) {
  return <FichaTemporada params={await params} idioma="pt" />
}
