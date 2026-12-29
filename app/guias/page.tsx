import ContenidoGuias, { metadataGuias } from './contenido'

export const metadata = metadataGuias('es')

export default function GuiasPage() {
  return <ContenidoGuias idioma="es" />
}
