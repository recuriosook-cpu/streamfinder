import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Set Up Your Account — Glynbox',
  description: 'Choose your streaming services and genres to get movie and show recommendations.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/en/onboarding' },
}

export { default } from '@/app/onboarding/page'
