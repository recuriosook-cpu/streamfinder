import ContenidoContacto, { metadataContacto } from '@/app/contacto/contenido'

export const metadata = metadataContacto('pt')

export default function ContactoPagePt() {
  return <ContenidoContacto idioma="pt" />
}
