import ContenidoEstrenos, { metadataEstrenos } from '@/app/estrenos/contenido'

/** Lo mismo que `app/estrenos/page.tsx`. */
export const revalidate = 3600

export const generateMetadata = () => metadataEstrenos('pt')

export default function EstrenosPagePt() {
  return <ContenidoEstrenos idioma="pt" />
}
