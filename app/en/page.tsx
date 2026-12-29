import ContenidoInicio, { metadataInicio, type Props } from '@/app/inicio'

/** Lo mismo que `app/page.tsx`. */
export const metadata = metadataInicio('en')

export default function InicioEn(props: Props) {
  return <ContenidoInicio {...props} idioma="en" />
}
