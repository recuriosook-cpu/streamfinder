import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Import from Letterboxd — Glynbox',
  description: 'Bring your watched movies, ratings, and reviews from Letterboxd to Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/en/importar' },
}

export { default } from '@/app/importar/page'
