import type { Metadata } from 'next'

const TITULO = 'What to Watch Today — Glynbox'
const DESCRIPCION = "What should you watch today? Tell us who you're watching with and what you're in the mood for, and we'll recommend something on your services. Or filter by genre and find what to watch on Netflix, Disney+, Amazon Prime, and more."

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  robots: { index: false, follow: true },
  openGraph: {
    locale:      'en_US',
    title:       TITULO,
    description: DESCRIPCION,
    url:         'https://www.glynbox.com/en/que-ver',
    images:      [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }],
  },
  twitter: {
    card:        'summary_large_image',
    title:       TITULO,
    description: 'What should you watch today? A recommendation from your services in just a few questions.',
    images:      ['https://www.glynbox.com/logo.png'],
  },
  alternates: { canonical: 'https://www.glynbox.com/en/que-ver' },
}

export { default } from '@/app/que-ver/page'
