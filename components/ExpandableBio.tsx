'use client'

import { useState } from 'react'
import { useTr } from '@/components/useIdioma'

const LIMIT = 400

export default function ExpandableBio({ bio, lang }: { bio: string; lang?: string }) {
  const t = useTr()
  const [expanded, setExpanded] = useState(false)
  const isLong = bio.length > LIMIT
  const text = !expanded && isLong ? bio.slice(0, LIMIT).trimEnd() + '…' : bio

  return (
    <div>
      <p lang={lang} className="text-zinc-300 leading-relaxed text-sm">{text}</p>
      {isLong && (
        <button
          onClick={() => setExpanded(v => !v)}
          className="mt-2 text-xs text-[#A0A0B0] hover:text-white transition-colors flex items-center gap-1"
        >
          {expanded ? t('Leer menos ↑', 'Ler menos ↑', 'Read less ↑') : t('Leer más ↓', 'Ler mais ↓', 'Read more ↓')}
        </button>
      )}
    </div>
  )
}
