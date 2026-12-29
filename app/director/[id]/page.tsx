import type { Metadata } from 'next'
import FichaDirector, { metadataDirector } from './ficha'

/**
 * La página de un director en castellano. Todo está en `ficha.tsx`, compartido
 * con la versión en portugués (`app/pt/director/[id]/page.tsx`). Sin ISR: ver el
 * comentario de `ficha.tsx`.
 */

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataDirector((await params).id, 'es')
}

export default async function DirectorPage({ params }: Props) {
  return <FichaDirector rawId={(await params).id} idioma="es" />
}
