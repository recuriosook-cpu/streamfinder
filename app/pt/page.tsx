import ContenidoInicio, { metadataInicio, type Props } from '@/app/inicio'

/** Lo mismo que `app/page.tsx`. */
export const metadata = metadataInicio('pt')

export default function InicioPt(props: Props) {
  return <ContenidoInicio {...props} idioma="pt" />
}
