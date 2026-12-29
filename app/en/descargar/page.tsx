import ContenidoDescargar, { metadataDescargar, type Props } from '@/app/descargar/contenido'

export const metadata = metadataDescargar('en')

export default function DescargarPageEn(props: Props) {
  return <ContenidoDescargar {...props} idioma="en" />
}
