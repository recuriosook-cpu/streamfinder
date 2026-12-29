import type { Metadata } from 'next'
import { alternativasDe } from '@/lib/idioma'

export const metadata: Metadata = {
  title: 'Anuncie no Glynbox — Anunciantes',
  description: 'Alcance quem escolhe o que ver na América Latina: banners, conteúdo patrocinado e menções no Glynbox, a comunidade de filmes e séries.',
  alternates: { canonical: 'https://www.glynbox.com/pt/anunciantes', languages: alternativasDe('/anunciantes') },
}

export { default } from '@/app/anunciantes/page'
