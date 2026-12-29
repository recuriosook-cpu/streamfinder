import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Settings — Glynbox',
  description: 'Your account, preferences, and data on Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/en/ajustes' },
}

export { default } from '@/app/ajustes/page'
