import Link from '@/components/Enlace'
import { fechaCorta, fotoUrl } from '@/lib/noticias'
import type { NoticiaTarjeta } from '@/lib/noticias-publicas'

export default function TarjetaNoticia({ n, destacada = false, nivel: Titulo = 'h2' }: { n: NoticiaTarjeta; destacada?: boolean; nivel?: 'h2' | 'h3' }) {
  return (
    <Link href={`/noticias/${n.slug}`} prefetch={false}
      className={`group flex h-full flex-col overflow-hidden rounded-2xl border border-[#2A2A3A] bg-[#13131A] transition-colors hover:border-[#FFFD02]/40 ${destacada ? 'md:flex-row' : ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={fotoUrl(n.foto, destacada ? 'w1280' : 'w780')} alt="" loading={destacada ? 'eager' : 'lazy'}
        className={`aspect-video w-full object-cover ${destacada ? 'md:w-3/5' : ''}`} />
      <div className={`flex flex-1 flex-col p-5 ${destacada ? 'md:justify-center md:p-8' : ''}`}>
        <Titulo className={`font-bold leading-snug text-white transition-colors group-hover:text-[#FFFD02] ${destacada ? 'text-xl md:text-2xl' : 'text-base'}`}>{n.titulo}</Titulo>
        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#A0A0B0]">{n.bajada}</p>
        <time dateTime={n.publicadaEn} className={`pt-4 text-xs text-zinc-500 ${destacada ? '' : 'mt-auto'}`}>{fechaCorta(n.publicadaEn)}</time>
      </div>
    </Link>
  )
}
