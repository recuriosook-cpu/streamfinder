import ContenidoGuias, { metadataGuias } from '@/app/guias/contenido'

export const metadata = metadataGuias('en')

export default function GuiasPageEn() {
  return <ContenidoGuias idioma="en" />
}
