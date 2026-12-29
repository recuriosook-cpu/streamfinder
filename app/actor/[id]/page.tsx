import type { Metadata } from 'next'
import FichaActor, { metadataActor } from './ficha'

/**
 * La página de un actor en castellano. Todo está en `ficha.tsx`, compartido con
 * la versión en portugués (`app/pt/actor/[id]/page.tsx`). Sin ISR: ver el
 * comentario de `ficha.tsx`.
 */

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataActor((await params).id, 'es')
}

export default async function ActorPage({ params }: Props) {
  return <FichaActor rawId={(await params).id} idioma="es" />
}
