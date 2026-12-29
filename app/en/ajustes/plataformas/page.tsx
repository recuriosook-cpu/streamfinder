import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'My Streaming Services — Glynbox',
  description: 'Choose the streaming services you have.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/en/ajustes/plataformas' },
}

export { default } from '@/app/ajustes/plataformas/page'
