import type { Metadata } from 'next'
import FichaDirector, { metadataDirector } from '@/app/director/[id]/ficha'

/**
 * La página de un director en inglés: la misma que `/director/[id]`
 * (`app/director/[id]/ficha.tsx`) con `idioma="en"`. Sin ISR: se cachea en la CDN
 * como la de castellano (`next.config.ts`).
 */

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataDirector((await params).id, 'en')
}

export default async function DirectorPageEn({ params }: Props) {
  return <FichaDirector rawId={(await params).id} idioma="en" />
}
