import ContenidoRuleta, { metadataRuleta } from '@/app/ruleta/contenido'

export const metadata = metadataRuleta('pt')

export default function RuletaPagePt() {
  return <ContenidoRuleta idioma="pt" />
}
