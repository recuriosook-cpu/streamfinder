import type { Metadata } from 'next'
import ContenidoSearch, { type Props } from './contenido'

/**
 * Los resultados de búsqueda no se indexan: cada `?q=` sería otra página casi
 * igual a las demás. `follow` deja que Google siga los links a las fichas.
 */
export const metadata: Metadata = {
  title: 'Buscar películas, series y personas — Glynbox',
  robots: { index: false, follow: true },
}

export default function SearchPage(props: Props) {
  return <ContenidoSearch {...props} idioma="es" />
}
