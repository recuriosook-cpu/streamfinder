'use client'

import { useRouter } from '@/components/useRouter'
import { ArrowLeft } from 'lucide-react'
import { useTr } from '@/components/useIdioma'

export default function BackButton() {
  const router = useRouter()
  const t = useTr()
  return (
    <button
      onClick={() => router.back()}
      className="inline-flex items-center gap-2 text-[#A0A0B0] hover:text-white mb-6 transition-colors"
    >
      <ArrowLeft size={16} />{t(' Volver', ' Voltar', ' Back')}
    </button>
  )
}
