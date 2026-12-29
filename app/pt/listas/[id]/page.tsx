import type { Metadata } from 'next'
import { metadataLista } from '@/app/listas/[id]/metadata'

/** Una lista en portugués. En castellano la metadata sale del layout. */
export async function generateMetadata(
  { params }: { params: Promise<{ id: string }> }
): Promise<Metadata> {
  return metadataLista((await params).id, 'pt')
}

export { default } from '@/app/listas/[id]/page'
