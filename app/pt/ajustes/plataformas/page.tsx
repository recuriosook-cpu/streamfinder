import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Minhas plataformas — Glynbox',
  description: 'Escolha as plataformas de streaming que você tem.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/pt/ajustes/plataformas' },
}

export { default } from '@/app/ajustes/plataformas/page'
