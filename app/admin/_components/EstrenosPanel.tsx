'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import type { EstrenosMetricas } from '@/app/api/admin/estrenos/route'
import { Bloque, Cifra, numero } from '@/app/admin/_components/AppMedicionPanel'
import { HoraCalculo } from '@/app/admin/_components/HoraCalculo'

/** Visitas a `/estrenos` y toques de "Bajar la app". Datos: `/api/admin/estrenos`. */

const pct = (n: number, de: number) => (de > 0 ? `${(Math.round((n / de) * 1000) / 10).toLocaleString('es-AR')}%` : '—')

export function EstrenosPanel({ recarga }: { recarga: number }) {
  const [datos, setDatos] = useState<EstrenosMetricas | null>(null)
  const [recibidoEn, setRecibidoEn] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [ventana, setVentana] = useState<'d7' | 'd30'>('d7')

  useEffect(() => {
    let vivo = true
    fetch('/api/admin/estrenos', { cache: 'no-store' })
      .then(async res => {
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json.message ?? `Error ${res.status}`)
        if (vivo) { setDatos(json as EstrenosMetricas); setRecibidoEn(Date.now()); setError(null) }
      })
      .catch(e => { if (vivo) setError(e instanceof Error ? e.message : 'No se pudo cargar') })
    return () => { vivo = false }
  }, [recarga])

  if (error || !datos) {
    return (
      <div className={`bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5 text-sm flex items-center gap-2 ${error ? 'text-red-300' : 'text-[#A0A0B0]'}`}>
        {error ? <><AlertTriangle size={15} /> Estrenos: {error}</> : <><Loader2 size={15} className="animate-spin" /> Cargando estrenos…</>}
      </div>
    )
  }

  const v = datos[ventana]
  return (
    <Bloque
      titulo="Estrenos de la semana"
      subtitulo={<>Visitas de personas a /estrenos y sus páginas, y quiénes tocaron “Bajar la app” ahí. Sin bots ni tus aparatos.</>}
    >
      <div className="-mt-3 mb-5"><HoraCalculo calculadoEn={datos.calculadoEn} recibidoEn={recibidoEn} /></div>
      <div className="flex gap-2 mb-4">
        {(['d7', 'd30'] as const).map(k => (
          <button
            key={k}
            onClick={() => setVentana(k)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${ventana === k ? 'bg-[#FFFD02] text-black' : 'bg-[#0A0A0F] text-[#A0A0B0] hover:text-white'}`}
          >
            {k === 'd7' ? '7 días' : '30 días'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Cifra label="Visitas" valor={numero(v.visitas)} detalle={<>{numero(v.personas)} personas</>} />
        <Cifra label="Desde Google" valor={numero(v.google)} detalle="entraron al sitio por acá" />
        <Cifra label="Tocaron “Bajar la app”" valor={numero(v.tocaron)} detalle={<>{numero(v.toques)} toques en total</>} />
        <Cifra label="Tocaron / personas" valor={<span className="text-[#FFFD02]">{pct(v.tocaron, v.personas)}</span>} detalle="la conversión del botón" />
      </div>
      {v.paginas.length === 0 ? (
        <p className="text-[#A0A0B0] text-sm py-6 text-center">Todavía no hay visitas en este período.</p>
      ) : (
        <table className="w-full text-xs mt-6">
          <thead>
            <tr className="text-left text-[#A0A0B0]">
              <th className="font-medium pb-2">Página</th>
              <th className="font-medium pb-2 text-right">Visitas</th>
              <th className="font-medium pb-2 text-right">Personas</th>
              <th className="font-medium pb-2 text-right">Tocaron</th>
            </tr>
          </thead>
          <tbody>
            {v.paginas.map(p => (
              <tr key={p.path} className="border-t border-[#2A2A3A] text-white tabular-nums">
                <td className="py-2 pr-3 break-all">{p.path.replace(/^\/estrenos\/?/, '') || 'índice'}</td>
                <td className="py-2 text-right">{numero(p.visitas)}</td>
                <td className="py-2 text-right">{numero(p.personas)}</td>
                <td className="py-2 text-right">{numero(p.tocaron)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Bloque>
  )
}
