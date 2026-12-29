import { Suspense } from 'react'
import type { Metadata } from 'next'
import { alternativasDe } from '@/lib/idioma'

export const metadata: Metadata = {
  alternates: { languages: alternativasDe('/auth') },
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0A0A0F]" />}>
      {children}
    </Suspense>
  )
}
