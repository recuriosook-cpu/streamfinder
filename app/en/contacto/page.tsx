import ContenidoContacto, { metadataContacto } from '@/app/contacto/contenido'

export const metadata = metadataContacto('en')

export default function ContactoPageEn() {
  return <ContenidoContacto idioma="en" />
}
