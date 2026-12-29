import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'My Favorites — Glynbox',
  description: 'The movies and shows you saved as favorites on Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/en/favorites' },
}

export { default } from '@/app/favorites/page'
