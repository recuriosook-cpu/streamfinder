import ContenidoSobre, { metadataSobre } from './contenido'

export const metadata = metadataSobre('es')

export default function SobrePage() {
  return <ContenidoSobre idioma="es" />
}
