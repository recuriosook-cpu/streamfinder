import type { Metadata } from 'next'
import FichaDirector, { metadataDirector } from '@/app/director/[id]/ficha'

/**
 * La página de un director en portugués de Brasil: la misma que `/director/[id]`
 * (`app/director/[id]/ficha.tsx`) con `idioma="pt"`. Sin ISR: se cachea en la CDN
 * como la de castellano (`next.config.ts`).
 */

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataDirector((await params).id, 'pt')
}

export default async function DirectorPagePt({ params }: Props) {
  return <FichaDirector rawId={(await params).id} idioma="pt" />
}
