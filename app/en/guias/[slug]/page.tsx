import type { Metadata } from 'next'
import { getAllGuideSlugs } from '@/lib/guides'
import ContenidoGuia, { metadataGuia } from '@/app/guias/[slug]/contenido'

type Props = { params: Promise<{ slug: string }> }

export async function generateStaticParams() {
  return getAllGuideSlugs().map(slug => ({ slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return metadataGuia((await params).slug, 'en')
}

export default async function GuideSlugPageEn({ params }: Props) {
  return <ContenidoGuia slug={(await params).slug} idioma="en" />
}
