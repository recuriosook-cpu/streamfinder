'use client'
import Link from '@/components/Enlace'
import { useRouter } from '@/components/useRouter'
import { useTr } from '@/components/useIdioma'

interface BreadcrumbItem {
  label: string
  href?: string
}

export default function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  const router = useRouter()
  const t = useTr()
  return (
    <nav className="flex items-center gap-2 text-sm text-[#A0A0B0] mb-4">
      <button onClick={() => router.back()} className="hover:text-white transition-colors flex items-center gap-1">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M19 12H5M12 19l-7-7 7-7"/>
        </svg>
        {t('Volver', 'Voltar', 'Back')}
      </button>
      <span>/</span>
      {items.map((item, i) => (
        <span key={i} className="flex items-center gap-2">
          {item.href ? (
            <Link prefetch={false} href={item.href} className="hover:text-white transition-colors">{item.label}</Link>
          ) : (
            <span className="text-white">{item.label}</span>
          )}
          {i < items.length - 1 && <span>/</span>}
        </span>
      ))}
    </nav>
  )
}
