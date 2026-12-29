import type { Metadata } from 'next'
import ContenidoSearch, { type Props } from '@/app/search/contenido'

export const metadata: Metadata = {
  title: 'Buscar filmes, séries e pessoas — Glynbox',
  robots: { index: false, follow: true },
}

export default function SearchPagePt(props: Props) {
  return <ContenidoSearch {...props} idioma="pt" />
}
