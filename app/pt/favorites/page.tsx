import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Meus favoritos — Glynbox',
  description: 'Os filmes e séries que você salvou como favoritos no Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/pt/favorites' },
}

export { default } from '@/app/favorites/page'
