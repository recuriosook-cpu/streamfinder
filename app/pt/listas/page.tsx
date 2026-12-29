import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'

/** El índice de listas en portugués. `noindex`: las listas son de los usuarios, en castellano. */
const title = 'Listas de filmes e séries — Glynbox'
const description = 'Descubra listas de filmes e séries selecionadas a dedo. Crie as suas e compartilhe com a comunidade.'
const url = 'https://www.glynbox.com/pt/listas'

export const metadata: Metadata = {
  title,
  description,
  itunes: itunesPara('/listas'),
  openGraph: {
    title,
    description,
    locale: 'pt_BR',
    url,
    siteName: 'Glynbox',
    images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Listas do Glynbox' }],
  },
  twitter: { card: 'summary_large_image', title, description },
  alternates: { canonical: url },
  robots: { index: false, follow: true },
}

export { default } from '@/app/listas/page'
