import type { Metadata } from 'next'

/**
 * El sitio en inglés: las mismas páginas con `/en` adelante. Cada
 * `page.tsx` de acá es un envoltorio de la de castellano (ver `lib/idioma.ts`).
 */
export const metadata: Metadata = {
  title: 'Glynbox — Find What to Watch Today',
  description: 'Find movies and shows to match your mood. Reviews, personalized recommendations, and a community of movie lovers.',
  keywords: 'movies, TV shows, streaming, where to watch, recommendations, reviews, Netflix, Disney+, Amazon Prime',
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://www.glynbox.com/en',
    siteName: 'Glynbox',
    title: 'Glynbox — Find What to Watch Today',
    description: 'Find movies and shows to match your mood. Reviews and personalized recommendations.',
    images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }],
  },
  twitter: {
    card: 'summary_large_image',
    site: '@glynboxapp',
    creator: '@glynboxapp',
    title: 'Glynbox — Find What to Watch Today',
    description: 'Find movies and shows to match your mood. Reviews and personalized recommendations.',
    images: ['https://www.glynbox.com/logo.png'],
  },
}

export default function LayoutEn({ children }: { children: React.ReactNode }) {
  return <div lang="en">{children}</div>
}
