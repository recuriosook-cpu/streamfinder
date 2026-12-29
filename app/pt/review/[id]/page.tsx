import type { Metadata } from 'next'
import PaginaResena, { metadataResena } from '@/app/review/[id]/contenido'

/** Una reseña en portugués. */

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataResena((await params).id, 'pt')
}

export default async function ReviewPagePt({ params }: Props) {
  return <PaginaResena id={(await params).id} idioma="pt" />
}
