import type { Metadata } from 'next'
import { metadataLista } from './metadata'

/**
 * La página de la lista es un componente de cliente y no puede exportar
 * metadata; sin esto heredaría la de `/listas`: el aviso de Safari abriría el
 * índice en la app y la canonical le diría a Google que la lista es `/listas`.
 */
export async function generateMetadata(
  { params }: { params: Promise<{ id: string }> }
): Promise<Metadata> {
  return metadataLista((await params).id, 'es')
}

export default function ListaLayout({ children }: { children: React.ReactNode }) {
  return children
}
