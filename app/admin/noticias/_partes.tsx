'use client'

import type { EstadoNoticia } from '@/lib/noticias'

export const input =
  'w-full bg-[#0A0A0F] border border-[#2A2A3A] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-[#FFFD02]/60'
export const botonGris =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2A2A3A] px-4 py-2.5 text-sm font-semibold text-white hover:border-[#FFFD02]/60 disabled:opacity-40 disabled:hover:border-[#2A2A3A]'
export const botonAmarillo =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FFFD02] px-4 py-2.5 text-sm font-semibold text-black disabled:opacity-40'

export async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message ?? `Error ${res.status}`)
  return data as T
}

export const mensaje = (e: unknown) =>
  e instanceof TypeError ? 'Error de red. Revisá la conexión y probá de nuevo.' : e instanceof Error ? e.message : 'Algo falló.'

const ESTADOS: Record<EstadoNoticia, [string, string]> = {
  borrador: ['Borrador', 'bg-zinc-700/50 text-zinc-300'],
  programada: ['Programada', 'bg-sky-500/15 text-sky-300'],
  publicada: ['Publicada', 'bg-emerald-500/15 text-emerald-300'],
}

export function Estado({ estado }: { estado: EstadoNoticia }) {
  const [nombre, clase] = ESTADOS[estado]
  return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${clase}`}>{nombre}</span>
}

export function Campo({ label, ayuda, children }: { label: string; ayuda?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs font-semibold text-[#A0A0B0]">
        {label}
        {ayuda && <span className="font-normal">{ayuda}</span>}
      </span>
      {children}
    </label>
  )
}

export function Bloque({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-[#2A2A3A] bg-[#13131A] p-4 sm:p-5">
      <h2 className="text-sm font-bold text-white">{titulo}</h2>
      {children}
    </section>
  )
}
