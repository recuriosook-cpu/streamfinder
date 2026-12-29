import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'My Profile — Glynbox',
  description: 'Your Glynbox profile.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/en/profile' },
}

export { default } from '@/app/profile/page'
