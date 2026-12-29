import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'

/** La comunidad en portugués. `noindex`: casi todo el texto es de los usuarios, en castellano. */
const title = 'Comunidade de cinema e séries — Glynbox'
const description = 'Resenhas, debates e a atividade de outros cinéfilos na comunidade de cinema e séries do Glynbox.'
const url = 'https://www.glynbox.com/pt/comunidad'

export const metadata: Metadata = {
  title,
  description,
  itunes: itunesPara('/comunidad'),
  openGraph: {
    title,
    description,
    locale: 'pt_BR',
    url,
    siteName: 'Glynbox',
    images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Comunidade Glynbox' }],
  },
  twitter: { card: 'summary_large_image', title, description },
  alternates: { canonical: url },
  robots: { index: false, follow: true },
}

export { default } from '@/app/comunidad/page'
