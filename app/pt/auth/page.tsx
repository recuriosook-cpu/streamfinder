import type { Metadata } from 'next'
import { alternativasDe } from '@/lib/idioma'

const title = 'Entrar ou criar conta — Glynbox'
const description = 'Entre no Glynbox ou crie sua conta grátis para salvar filmes e séries, escrever resenhas e receber recomendações.'
const url = 'https://www.glynbox.com/pt/auth'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url, languages: alternativasDe('/auth') },
  openGraph: {
    type: 'website',
    locale: 'pt_BR',
    url,
    siteName: 'Glynbox',
    title,
    description,
    images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }],
  },
}

export { default } from '@/app/auth/page'
