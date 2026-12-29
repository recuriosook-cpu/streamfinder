import ContenidoDescargar, { metadataDescargar, type Props } from '@/app/descargar/contenido'

export const metadata = metadataDescargar('pt')

export default function DescargarPagePt(props: Props) {
  return <ContenidoDescargar {...props} idioma="pt" />
}
