import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Ajustes — Glynbox',
  description: 'Sua conta, suas preferências e seus dados no Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/pt/ajustes' },
}

export { default } from '@/app/ajustes/page'
