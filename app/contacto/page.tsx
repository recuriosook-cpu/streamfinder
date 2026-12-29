import ContenidoContacto, { metadataContacto } from './contenido'

export const metadata = metadataContacto('es')

export default function ContactoPage() {
  return <ContenidoContacto idioma="es" />
}
