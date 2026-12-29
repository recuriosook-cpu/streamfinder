import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'

/** Crear o editar una lista, en inglés. */
const title = 'Create a List — Glynbox'
const description = 'Put together a list of movies and shows and share it with the Glynbox community.'
const url = 'https://www.glynbox.com/en/listas/nueva'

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

export { default } from '@/app/listas/nueva/page'
