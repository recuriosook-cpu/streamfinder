import ContenidoGenero, { metadataGenero, type Props } from '@/app/generos/[id]/contenido'

/** Los mismos valores que `app/generos/[id]/page.tsx`, donde está el porqué. */
export const revalidate = 3600

export async function generateStaticParams() {
  return []
}

export const generateMetadata = (props: Props) => metadataGenero(props, 'en')

export default function GeneroPageEn(props: Props) {
  return <ContenidoGenero {...props} idioma="en" />
}
