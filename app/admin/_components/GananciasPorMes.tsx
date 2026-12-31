'use client'

import { useEffect, useState } from 'react'
import type { GananciasPorMes as Datos } from '@/app/api/admin/ganancias/route'
import {
  ResponsiveContainer, BarChart, Bar, Cell,
  XAxis, YAxis, Tooltip, CartesianGrid,
} from 'recharts'

const usd = (n: number) =>
  `US$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const nombreMes = (mes: string, month: 'short' | 'long') =>
  new Date(`${mes}T12:00:00Z`).toLocaleDateString('es-AR', {
    month, year: month === 'short' ? '2-digit' : 'numeric', timeZone: 'UTC',
  })

/** El mes y, debajo del que está en curso, "parcial". */
function EtiquetaMes({ x = 0, y = 0, payload, parcial }: {
  x?: number | string; y?: number | string; payload?: { value: string }; parcial?: string
}) {
  if (!payload) return null
  return (
    <text x={x} y={y} textAnchor="middle" fill="#A0A0B0" fontSize={11}>
      <tspan x={x} dy={10}>{nombreMes(payload.value, 'short')}</tspan>
      {payload.value === parcial && <tspan x={x} dy={13} fill="#FFFD02" fontSize={10}>parcial</tspan>}
    </text>
  )
}

/** Lo ganado por mes con los anuncios de una app, con el estilo de "Actividad por día". */
export function GananciasPorMes({ datos, cargando }: { datos: Datos | null; cargando: boolean }) {
  const parcial = datos?.meses.find(m => m.parcial)?.mes

  return (
    <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <h2 className="text-sm font-semibold text-white mb-1">Ganancias por mes — últimos 12 meses</h2>
          <p className="text-xs text-[#A0A0B0]">AdMob + mediación · USD · estimado · meses según hora de EE. UU.</p>
        </div>
        {datos?.total != null && (
          <div className="text-right shrink-0">
            <p className="text-lg font-bold text-white tabular-nums leading-tight">{usd(datos.total)}</p>
            <p className="text-xs text-[#A0A0B0]">Total 12 meses</p>
          </div>
        )}
      </div>
      {!datos || datos.total == null ? (
        <p className="text-[#A0A0B0] text-sm py-12 text-center">
          {datos ? 'Todavía sin datos: se cargan una vez por día' : cargando ? 'Cargando…' : 'No se pudieron leer las ganancias'}
        </p>
      ) : (
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={datos.meses} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2A2A3A" />
            <XAxis dataKey="mes" height={36} tick={<EtiquetaMes parcial={parcial} />} tickLine={false} axisLine={false} />
            <YAxis
              tick={{ fill: '#A0A0B0', fontSize: 10 }}
              tickFormatter={(v: number) => v.toLocaleString('es-AR', { maximumFractionDigits: 2 })}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              contentStyle={{ background: '#1C1C27', border: '1px solid #2A2A3A', borderRadius: 8, color: '#fff', fontSize: 12 }}
              cursor={{ fill: 'rgba(255,253,2,0.05)' }}
              labelFormatter={mes => nombreMes(String(mes), 'long') + (mes === parcial ? ' (parcial)' : '')}
              formatter={v => usd(Number(v))}
            />
            <Bar dataKey="ganancia" name="Ganancia" fill="#F59E0B" radius={[3, 3, 0, 0]}>
              {datos.meses.map(m => <Cell key={m.mes} fillOpacity={m.parcial ? 0.5 : 1} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  )
}

/** El mismo gráfico con lo de Potion Bottle, que pide sus propios datos. */
export function GananciasPorMesDePotion({ recarga }: { recarga: number }) {
  const [datos, setDatos] = useState<Datos | null>(null)
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    let vigente = true
    fetch('/api/admin/ganancias?app=potion', { cache: 'no-store' })
      .then(r => (r.ok ? (r.json() as Promise<Datos>) : null))
      .catch(() => null)
      .then(d => {
        if (!vigente) return
        setDatos(d)
        setCargando(false)
      })
    return () => { vigente = false }
  }, [recarga])

  return <GananciasPorMes datos={datos} cargando={cargando} />
}
