import type { Metadata } from 'next'
import PaginaResena, { metadataResena } from '@/app/review/[id]/contenido'

/** Una reseña en inglés. */

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataResena((await params).id, 'en')
}

export default async function ReviewPageEn({ params }: Props) {
  return <PaginaResena id={(await params).id} idioma="en" />
}
