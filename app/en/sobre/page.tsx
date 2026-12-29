import ContenidoSobre, { metadataSobre } from '@/app/sobre/contenido'

export const metadata = metadataSobre('en')

export default function SobrePageEn() {
  return <ContenidoSobre idioma="en" />
}
