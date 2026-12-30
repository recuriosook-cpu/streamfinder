import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Import from Letterboxd, Sofa Time or IMDb — Glynbox',
  description: 'Bring your watched titles, ratings and watchlist from Letterboxd, Sofa Time or IMDb to Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/en/importar' },
}

export { default } from '@/app/importar/page'
