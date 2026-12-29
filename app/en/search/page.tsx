import type { Metadata } from 'next'
import ContenidoSearch, { type Props } from '@/app/search/contenido'

export const metadata: Metadata = {
  title: 'Search Movies, Shows, and People — Glynbox',
  robots: { index: false, follow: true },
}

export default function SearchPageEn(props: Props) {
  return <ContenidoSearch {...props} idioma="en" />
}
