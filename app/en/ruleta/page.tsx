import ContenidoRuleta, { metadataRuleta } from '@/app/ruleta/contenido'

export const metadata = metadataRuleta('en')

export default function RuletaPageEn() {
  return <ContenidoRuleta idioma="en" />
}
