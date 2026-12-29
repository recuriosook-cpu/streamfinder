import ContenidoEstrenosPlataforma, { metadataEstrenosPlataforma, type Props } from '@/app/estrenos/[plataforma]/[pais]/contenido'

/** Lo mismo que `app/estrenos/[plataforma]/[pais]/page.tsx`: 46 páginas fijas. */
export const revalidate = 3600

export async function generateStaticParams() {
  return []
}

export const generateMetadata = (props: Props) => metadataEstrenosPlataforma(props, 'en')

export default function EstrenosPlataformaPageEn(props: Props) {
  return <ContenidoEstrenosPlataforma {...props} idioma="en" />
}
