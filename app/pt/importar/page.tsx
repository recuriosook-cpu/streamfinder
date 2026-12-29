import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Importar do Letterboxd — Glynbox',
  description: 'Traga seus filmes vistos, notas e resenhas do Letterboxd para o Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/pt/importar' },
}

export { default } from '@/app/importar/page'
