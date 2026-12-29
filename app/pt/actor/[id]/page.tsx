import type { Metadata } from 'next'
import FichaActor, { metadataActor } from '@/app/actor/[id]/ficha'

/**
 * La página de un actor en portugués de Brasil: la misma que `/actor/[id]`
 * (`app/actor/[id]/ficha.tsx`) con `idioma="pt"`. Sin ISR: se cachea en la CDN
 * como la de castellano (`next.config.ts`).
 */

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataActor((await params).id, 'pt')
}

export default async function ActorPagePt({ params }: Props) {
  return <FichaActor rawId={(await params).id} idioma="pt" />
}
