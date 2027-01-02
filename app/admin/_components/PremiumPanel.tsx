'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import type { PremiumDemanda } from '@/app/api/admin/premium/route'
import { Bloque, Cifra, numero } from '@/app/admin/_components/AppMedicionPanel'
import { HoraCalculo } from '@/app/admin/_components/HoraCalculo'

/**
 * "Glynbox Premium (prueba de demanda)": cuánta gente vio la tarjeta de la
 * app, abrió la pantalla y tocó "Avisame" o "Ahora no". Los datos y de dónde
 * sale cada número están en `/api/admin/premium`.
 */

/**
 * El nombre en castellano. No `countryName` de `lib/countries`: ese cae en
 * Argentina con un código que la web no tiene, y la app tiene más países.
 */
function nombrePais(code: string): string {
  if (code === '—') return 'Sin dato'
  try {
    return new Intl.DisplayNames(['es'], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

const pctDe = (n: number, de: number) =>
  de > 0 ? `${(Math.round((n / de) * 1000) / 10).toLocaleString('es-AR')}%` : '—'

function Barras({ filas }: { filas: { label: string; n: number }[] }) {
  const max = Math.max(1, ...filas.map(f => f.n))
  const total = filas.reduce((s, f) => s + f.n, 0)
  return (
    <div className="space-y-2">
      {filas.map(f => (
        <div key={f.label} className="flex items-center gap-3 text-xs">
          <span className="w-28 shrink-0 truncate text-[#A0A0B0]">{f.label}</span>
          <div className="flex-1 h-2 rounded-full bg-[#0A0A0F] overflow-hidden">
            <div className="h-full rounded-full bg-[#FFFD02]" style={{ width: `${(f.n / max) * 100}%` }} />
          </div>
          <span className="w-20 shrink-0 text-right tabular-nums text-white">
            {numero(f.n)} <span className="text-zinc-500">{pctDe(f.n, total)}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

function Sub({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[#2A2A3A] bg-[#0A0A0F]/40 p-4">
      <p className="text-[11px] uppercase tracking-wide text-[#A0A0B0] mb-3">{titulo}</p>
      {children}
    </div>
  )
}

export function PremiumPanel({ recarga }: { recarga: number }) {
  const [datos, setDatos] = useState<PremiumDemanda | null>(null)
  const [recibidoEn, setRecibidoEn] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    fetch('/api/admin/premium', { cache: 'no-store' })
      .then(async res => {
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json.message ?? `Error ${res.status}`)
        if (vivo) { setDatos(json as PremiumDemanda); setRecibidoEn(Date.now()); setError(null) }
      })
      .catch(e => { if (vivo) setError(e instanceof Error ? e.message : 'No se pudo cargar') })
    return () => { vivo = false }
  }, [recarga])

  if (error) {
    return (
      <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5 text-sm text-red-300 flex items-center gap-2">
        <AlertTriangle size={15} /> Glynbox Premium: {error}
      </div>
    )
  }
  if (!datos) {
    return (
      <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5 text-sm text-[#A0A0B0] flex items-center gap-2">
        <Loader2 size={15} className="animate-spin" /> Cargando Glynbox Premium…
      </div>
    )
  }

  const desde = new Date(datos.desde).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })

  return (
    <Bloque
      titulo="Glynbox Premium (prueba de demanda)"
      subtitulo={
        <>
          Personas distintas, sólo la app, desde el {desde} (el update que lo sacó). No hay pagos: la tarjeta
          (inicio y perfil) y la fila de Ajustes llevan a una pantalla con beneficios, precio y “Avisame cuando salga”.
        </>
      }
    >
      <div className="-mt-3 mb-5"><HoraCalculo calculadoEn={datos.calculadoEn} recibidoEn={recibidoEn} /></div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Cifra label="Vieron la tarjeta" valor={numero(datos.vieronTarjeta)} detalle="inicio, perfil o Ajustes" />
        <Cifra
          label="Abrieron la pantalla"
          valor={numero(datos.abrieronPantalla)}
          detalle={<>{pctDe(datos.abrieronPantalla, datos.vieronTarjeta)} de los que la vieron</>}
        />
        <Cifra
          label="Tocaron “Avisame”"
          valor={numero(datos.avisame)}
          detalle="una vez por usuario"
        />
        <Cifra
          label="“Avisame” / abrieron"
          valor={
            <span className="text-[#FFFD02]">
              {datos.pctAvisame === null ? '—' : `${datos.pctAvisame.toLocaleString('es-AR')}%`}
            </span>
          }
          detalle="la conversión de la prueba"
        />
        <Cifra
          label="Tocaron “Ahora no”"
          valor={numero(datos.ahoraNo)}
          detalle={<>{numero(datos.atras)} más se fueron con atrás</>}
        />
      </div>

      <p className="text-xs font-semibold text-white mt-6 mb-3">“Avisame”, desglosado</p>
      {datos.avisame === 0 ? (
        <p className="text-[#A0A0B0] text-sm py-4 text-center">Todavía nadie tocó “Avisame”.</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <Sub titulo="Región de precio">
            <Barras
              filas={[
                { label: 'Latinoamérica', n: datos.porRegion.latam },
                { label: 'Resto', n: datos.porRegion.resto },
              ]}
            />
            <p className="text-[10px] text-zinc-500 mt-3">LatAm ve 1,99 / 12,99 USD; el resto 2,99 / 19,99 USD.</p>
          </Sub>
          <Sub titulo="País (top 10)">
            <Barras
              filas={datos.porPais.map(p => ({
                label: nombrePais(p.pais),
                n: p.personas,
              }))}
            />
          </Sub>
          <Sub titulo="Aparato">
            <Barras
              filas={[
                { label: 'iPhone', n: datos.porAparato.ios },
                { label: 'Android', n: datos.porAparato.android },
                ...(datos.porAparato.otro > 0 ? [{ label: 'Otro', n: datos.porAparato.otro }] : []),
              ]}
            />
          </Sub>
        </div>
      )}
    </Bloque>
  )
}
