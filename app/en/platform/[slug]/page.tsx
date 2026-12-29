import { ALL_PLATFORMS } from '@/lib/providers'
import ContenidoPlataforma, { metadataPlataforma, type Props } from '@/app/platform/[slug]/contenido'

export async function generateStaticParams() {
  return ALL_PLATFORMS.map(p => ({ slug: p.slug }))
}

export const generateMetadata = (props: Props) => metadataPlataforma(props, 'en')

export default function PlatformPageEn(props: Props) {
  return <ContenidoPlataforma {...props} idioma="en" />
}
