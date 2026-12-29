import ContenidoEstrenos, { metadataEstrenos } from './contenido'

/**
 * `/estrenos`: el índice de las páginas de estrenos de la semana. ISR de una
 * hora: son 47 páginas fijas, no el catálogo (ver la nota de
 * `app/movie/[id]/ficha.tsx` sobre el costo de ISR con ids infinitos).
 */
export const revalidate = 3600

export const generateMetadata = () => metadataEstrenos('es')

export default function EstrenosPage() {
  return <ContenidoEstrenos idioma="es" />
}
