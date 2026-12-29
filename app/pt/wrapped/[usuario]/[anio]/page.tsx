import type { Metadata } from 'next'
import Wrapped, { metadataWrapped } from '@/app/wrapped/[usuario]/[anio]/wrapped'

/** El Wrapped en portugués: la misma página que `/wrapped/[usuario]/[anio]` con `idioma="pt"`. */

interface Props {
  params: Promise<{ usuario: string; anio: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataWrapped(await params, 'pt')
}

export default async function WrappedPagePt({ params }: Props) {
  return <Wrapped params={await params} idioma="pt" />
}
