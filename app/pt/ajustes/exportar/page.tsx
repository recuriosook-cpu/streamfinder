import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Exportar meus dados — Glynbox',
  description: 'Baixe seus dados do Glynbox em JSON ou em CSV para o Letterboxd.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/pt/ajustes/exportar' },
}

export { default } from '@/app/ajustes/exportar/page'
