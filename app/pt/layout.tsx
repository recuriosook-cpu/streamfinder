import type { Metadata } from 'next'

/**
 * El sitio en portugués de Brasil: las mismas páginas con `/pt` adelante. Cada
 * `page.tsx` de acá es un envoltorio de la de castellano (ver `lib/idioma.ts`).
 */
export const metadata: Metadata = {
  title: 'Glynbox — Descubra o que ver hoje',
  description: 'Encontre filmes e séries que combinam com o seu momento. Resenhas, recomendações personalizadas e uma comunidade de cinéfilos.',
  keywords: 'filmes, séries, streaming, recomendações, resenhas, Netflix, Disney+, Amazon Prime, cinema, Brasil',
  openGraph: {
    type: 'website',
    locale: 'pt_BR',
    url: 'https://www.glynbox.com/pt',
    siteName: 'Glynbox',
    title: 'Glynbox — Descubra o que ver hoje',
    description: 'Encontre filmes e séries que combinam com o seu momento. Resenhas e recomendações personalizadas.',
    images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }],
  },
  twitter: {
    card: 'summary_large_image',
    site: '@glynboxapp',
    creator: '@glynboxapp',
    title: 'Glynbox — Descubra o que ver hoje',
    description: 'Encontre filmes e séries que combinam com o seu momento. Resenhas e recomendações personalizadas.',
    images: ['https://www.glynbox.com/logo.png'],
  },
}

export default function LayoutPt({ children }: { children: React.ReactNode }) {
  return <div lang="pt-BR">{children}</div>
}
