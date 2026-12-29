import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'

/** El índice de listas en inglés. `noindex`: las listas son de los usuarios, en castellano. */
const title = 'Movie and TV Show Lists — Glynbox'
const description = 'Discover hand-picked movie and TV show lists. Create your own and share them with the community.'
const url = 'https://www.glynbox.com/en/listas'

export const metadata: Metadata = {
  title,
  description,
  itunes: itunesPara('/listas'),
  openGraph: {
    title,
    description,
    locale: 'en_US',
    url,
    siteName: 'Glynbox',
    images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox Lists' }],
  },
  twitter: { card: 'summary_large_image', title, description },
  alternates: { canonical: url },
  robots: { index: false, follow: true },
}

export { default } from '@/app/listas/page'
