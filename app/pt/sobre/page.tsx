import ContenidoSobre, { metadataSobre } from '@/app/sobre/contenido'

export const metadata = metadataSobre('pt')

export default function SobrePagePt() {
  return <ContenidoSobre idioma="pt" />
}
