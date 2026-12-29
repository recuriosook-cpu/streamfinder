import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Configure sua conta — Glynbox',
  description: 'Escolha suas plataformas e seus gêneros para receber recomendações de filmes e séries.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/pt/onboarding' },
}

export { default } from '@/app/onboarding/page'
