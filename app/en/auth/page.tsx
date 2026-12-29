import type { Metadata } from 'next'
import { alternativasDe } from '@/lib/idioma'

const title = 'Sign In or Create an Account — Glynbox'
const description = 'Sign in to Glynbox or create your free account to save movies and shows, write reviews, and get recommendations.'
const url = 'https://www.glynbox.com/en/auth'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url, languages: alternativasDe('/auth') },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url,
    siteName: 'Glynbox',
    title,
    description,
    images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }],
  },
}

export { default } from '@/app/auth/page'
