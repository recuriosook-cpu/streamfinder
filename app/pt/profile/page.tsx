import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Meu perfil — Glynbox',
  description: 'Seu perfil no Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/pt/profile' },
}

export { default } from '@/app/profile/page'
