'use client'

import { useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import Link from '@/components/Enlace'
import { fechaCorta, fotoUrl } from '@/lib/noticias'
import type { NoticiaFicha } from '@/lib/noticias-publicas'

/** Las noticias de una película, una serie o una persona, de la más nueva a la más vieja. Sólo en las fichas en castellano. */
export default function NoticiasCarrusel({ noticias }: { noticias: NoticiaFicha[] }) {
  const tira = useRef<HTMLUListElement>(null)
  if (noticias.length === 0) return null
  const mover = (signo: 1 | -1) => tira.current?.scrollBy({ left: signo * 300, behavior: 'smooth' })
  const flecha = 'hidden h-8 w-8 items-center justify-center rounded-full border border-[#2A2A3A] bg-[#1C1C27] text-white transition-colors hover:bg-zinc-700 md:flex'

  return (
    <section className="my-10" aria-labelledby="noticias-ficha">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id="noticias-ficha" className="text-xl font-bold">Noticias</h2>
        <div className="flex items-center gap-2">
          <Link href="/noticias" prefetch={false} className="mr-1 text-xs font-semibold text-[#FFFD02] hover:text-[#FFF84D]">Ver todas →</Link>
          {noticias.length > 3 && (
            <>
              <button type="button" onClick={() => mover(-1)} aria-label="Anteriores" className={flecha}><ChevronLeft size={16} /></button>
              <button type="button" onClick={() => mover(1)} aria-label="Siguientes" className={flecha}><ChevronRight size={16} /></button>
            </>
          )}
        </div>
      </div>
      <ul ref={tira} className="no-scrollbar flex snap-x gap-4 overflow-x-auto pb-2">
        {noticias.map(n => (
          <li key={n.id} className="w-[260px] shrink-0 snap-start sm:w-[284px]">
            <Link href={`/noticias/${n.slug}`} prefetch={false}
              className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#2A2A3A] bg-[#13131A] transition-colors hover:border-[#FFFD02]/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fotoUrl(n.foto, 'w780')} alt="" loading="lazy" className="aspect-video w-full object-cover" />
              <div className="flex flex-1 flex-col p-4">
                <h3 className="line-clamp-3 text-sm font-semibold leading-snug text-white transition-colors group-hover:text-[#FFFD02]">{n.titulo}</h3>
                <time dateTime={n.publicadaEn} className="mt-auto pt-3 text-xs text-[#A0A0B0]">{fechaCorta(n.publicadaEn)}</time>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
