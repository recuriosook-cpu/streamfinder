import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'

/** La comunidad en inglés. `noindex`: casi todo el texto es de los usuarios, en castellano. */
const title = 'Movie and TV Community — Glynbox'
const description = 'Reviews, discussions, and activity from other movie lovers in the Glynbox movie and TV community.'
const url = 'https://www.glynbox.com/en/comunidad'

export const metadata: Metadata = {
  title,
  description,
  itunes: itunesPara('/comunidad'),
  openGraph: {
    title,
    description,
    locale: 'en_US',
    url,
    siteName: 'Glynbox',
    images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox Community' }],
  },
  twitter: { card: 'summary_large_image', title, description },
  alternates: { canonical: url },
  robots: { index: false, follow: true },
}

export { default } from '@/app/comunidad/page'
