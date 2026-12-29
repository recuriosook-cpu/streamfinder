import type { Metadata } from 'next'
import { alternativasDe } from '@/lib/idioma'

export const metadata: Metadata = {
  title: 'Advertise on Glynbox',
  description: 'Reach people deciding what to watch in Latin America: banners, sponsored content, and mentions on Glynbox, the movie and TV community.',
  alternates: { canonical: 'https://www.glynbox.com/en/anunciantes', languages: alternativasDe('/anunciantes') },
}

export { default } from '@/app/anunciantes/page'
