import type { Metadata } from 'next'
import { alternativasDe } from '@/lib/idioma'

export const metadata: Metadata = {
  title: 'Central de ajuda — Glynbox',
  description: 'Respostas para as perguntas frequentes sobre o Glynbox e como entrar em contato com o suporte.',
  alternates: { canonical: 'https://www.glynbox.com/pt/soporte', languages: alternativasDe('/soporte') },
}

export { default } from '@/app/soporte/page'
