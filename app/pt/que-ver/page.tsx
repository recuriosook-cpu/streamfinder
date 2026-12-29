import type { Metadata } from 'next'

const TITULO = 'O que ver hoje — Glynbox'
const DESCRIPCION = 'O que ver hoje? Conte com quem você vai ver e do que está a fim, e recomendamos algo das suas plataformas. Ou filtre por gênero e encontre o que ver na Netflix, Disney+, Amazon Prime e mais.'

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  robots: { index: false, follow: true },
  openGraph: {
    locale:      'pt_BR',
    title:       TITULO,
    description: DESCRIPCION,
    url:         'https://www.glynbox.com/pt/que-ver',
    images:      [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }],
  },
  twitter: {
    card:        'summary_large_image',
    title:       TITULO,
    description: 'O que ver hoje? Uma recomendação das suas plataformas em poucas perguntas.',
    images:      ['https://www.glynbox.com/logo.png'],
  },
  alternates: { canonical: 'https://www.glynbox.com/pt/que-ver' },
}

export { default } from '@/app/que-ver/page'
