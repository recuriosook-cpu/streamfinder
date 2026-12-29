'use client'

import { Check, Circle } from 'lucide-react'
import { useTr } from '@/components/useIdioma'

/**
 * "Completá tu perfil" en el perfil propio: foto, nombre visible y bio, por
 * qué conviene y el premio (20 puntos una vez, los da la base:
 * supabase-perfil-completo-2026-10.sql). Es la misma tarjeta que
 * `CompletarPerfilCard` de la app, que además da el logro "Perfil completo".
 */

export const PUNTOS_PERFIL_COMPLETO = 20

const lleno = (v: string | null | undefined) => (v ?? '').trim().length > 0

export function perfilCompleto(p: { avatar_url: string | null; display_name: string | null; bio: string | null }) {
  return lleno(p.avatar_url) && lleno(p.display_name) && lleno(p.bio)
}

interface Props {
  avatarUrl: string | null
  displayName: string | null
  bio: string | null
  onCompletar: () => void
}

export default function CompletarPerfil({ avatarUrl, displayName, bio, onCompletar }: Props) {
  const t = useTr()
  const pasos = [
    { listo: lleno(avatarUrl), texto: t('Foto', 'Foto', 'Photo') },
    { listo: lleno(displayName), texto: t('Nombre visible', 'Nome de exibição', 'Display name') },
    { listo: lleno(bio), texto: 'Bio' },
  ]
  const hechos = pasos.filter(p => p.listo).length

  return (
    <section className="rounded-2xl border border-[#2A2A3A] bg-[#13131A] p-4">
      <div className="flex items-center justify-between">
        <p className="text-base font-bold text-white">{t('Completá tu perfil', 'Complete seu perfil', 'Complete your profile')}</p>
        <p className="text-xs font-bold text-[#FFFD02]">{hechos} {t('de', 'de', 'of')} 3</p>
      </div>
      <div className="mt-3 flex gap-1">
        {[0, 1, 2].map(i => (
          <div key={i} className={`h-1.5 flex-1 rounded-full ${i < hechos ? 'bg-[#FFFD02]' : 'bg-[#2A2A3A]'}`} />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-4">
        {pasos.map(p => (
          <span key={p.texto} className={`inline-flex items-center gap-1 text-xs ${p.listo ? 'text-white' : 'text-[#A0A0B0]'}`}>
            {p.listo ? <Check size={13} className="text-[#FFFD02]" /> : <Circle size={12} />}
            {p.texto}
          </span>
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-[#A0A0B0]">
        {t(
          <>Con foto aparecés en &quot;Gente con tu gusto&quot; y es más fácil que te sigan. Completalo y sumás{' '}
          {PUNTOS_PERFIL_COMPLETO} puntos.</>,
          <>Com foto, você aparece em &quot;Gente com o seu gosto&quot; e fica mais fácil que te sigam. Complete e ganhe{' '}
          {PUNTOS_PERFIL_COMPLETO} pontos.</>,
          <>With a photo, you&apos;ll show up in &quot;People with your taste&quot; and it&apos;s easier for people to follow you. Complete it and earn{' '}{PUNTOS_PERFIL_COMPLETO} points.</>,
        )}
      </p>
      <button
        type="button"
        onClick={onCompletar}
        className="mt-3 rounded-full bg-[#FFFD02] px-4 py-2 text-sm font-bold text-black hover:bg-[#E5EB00]"
      >
        {t('Completar', 'Completar', 'Complete')}
      </button>
    </section>
  )
}
