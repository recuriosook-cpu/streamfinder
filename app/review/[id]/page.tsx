import type { Metadata } from 'next'
import PaginaResena, { metadataResena } from './contenido'

/** Una reseña en castellano. Todo está en `contenido.tsx`, compartido con `/pt/review/[id]`. */

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataResena((await params).id, 'es')
}

export default async function ReviewPage({ params }: Props) {
  return <PaginaResena id={(await params).id} idioma="es" />
}
