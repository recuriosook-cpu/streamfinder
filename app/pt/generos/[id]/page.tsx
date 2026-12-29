import ContenidoGenero, { metadataGenero, type Props } from '@/app/generos/[id]/contenido'

/** Los mismos valores que `app/generos/[id]/page.tsx`, donde está el porqué. */
export const revalidate = 3600

export async function generateStaticParams() {
  return []
}

export const generateMetadata = (props: Props) => metadataGenero(props, 'pt')

export default function GeneroPagePt(props: Props) {
  return <ContenidoGenero {...props} idioma="pt" />
}
