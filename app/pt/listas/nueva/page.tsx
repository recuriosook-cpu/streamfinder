import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'

/** Crear o editar una lista, en portugués. */
const title = 'Criar lista — Glynbox'
const description = 'Monte uma lista de filmes e séries e compartilhe com a comunidade do Glynbox.'
const url = 'https://www.glynbox.com/pt/listas/nueva'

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

export { default } from '@/app/listas/nueva/page'
