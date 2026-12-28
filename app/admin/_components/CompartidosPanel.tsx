'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { CompartidosMetricas } from '@/app/api/admin/compartidos/route'
import { Bloque, Cifra, numero } from '@/app/admin/_components/AppMedicionPanel'
import { HoraCalculo } from '@/app/admin/_components/HoraCalculo'
import { NOMBRE_DE_RED, NOMBRE_DE_TIPO } from '@/lib/compartir-datos'

/** Cuánto se comparte Glynbox y cuánta gente trae. Datos: `/api/admin/compartidos`. */

const nombre = (nombres: Record<string, string>, clave: string) => nombres[clave] ?? clave
const diaCorto = (dia: string) => `${Number(dia.slice(8, 10))}/${Number(dia.slice(5, 7))}`

function Titulo({ children }: { children: ReactNode }) {
  return <h3 className="text-xs font-semibold text-white mb-3">{children}</h3>
}

export function CompartidosPanel({ recarga }: { recarga: number }) {
  const [res, setRes] = useState<CompartidosMetricas | null>(null)
  const [recibidoEn, setRecibidoEn] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    fetch('/api/admin/compartidos', { cache: 'no-store' })
      .then(async r => {
        const json = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(json.message ?? `Error ${r.status}`)
        if (vivo) { setRes(json as CompartidosMetricas); setRecibidoEn(Date.now()); setError(null) }
      })
      .catch(e => { if (vivo) setError(e instanceof Error ? e.message : 'No se pudo cargar') })
    return () => { vivo = false }
  }, [recarga])

  if (!res) {
    return (
      <div className={`bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5 text-sm flex items-center gap-2 ${error ? 'text-red-300' : 'text-[#A0A0B0]'}`}>
        {error ? <><AlertTriangle size={15} /> Compartidos: {error}</> : <><Loader2 size={15} className="animate-spin" /> Cargando compartidos…</>}
      </div>
    )
  }

  const d = res.datos
  const maxTipo = Math.max(1, ...d.tipos.map(t => t.toques))

  return (
    <Bloque
      titulo="Compartidos"
      subtitulo={<>Toques en “Compartir” en la app y en la web, y gente que llegó por esos links, últimos 30 días. Sin bots ni tus aparatos. Hasta la 1.0.28 la app sólo cuenta las historias: faltan fichas, reseñas y perfiles.</>}
    >
      <div className="-mt-3 mb-5">
        <HoraCalculo calculadoEn={res.calculadoEn} recibidoEn={recibidoEn} />
        {error && <p className="text-[10px] text-amber-300/90">No se pudo actualizar recién; queda lo que ya estaba cargado.</p>}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Cifra label="Compartidos" valor={numero(d.toques)} detalle={<>{numero(d.toquesApp)} en la app · {numero(d.toques - d.toquesApp)} en la web</>} />
        <Cifra label="Eligieron por dónde" valor={numero(d.eligieron)} detalle="el resto cerró el menú o el teléfono no lo informó" />
        <Cifra label="Visitas que llegaron" valor={numero(d.visitas)} detalle={<>{numero(d.visitasApp)} abrieron la app · {numero(d.visitas - d.visitasApp)} la web</>} />
        <Cifra label="Registros" valor={<span className="text-[#FFFD02]">{numero(d.registros)}</span>} detalle="hasta 7 días después de entrar" />
      </div>

      <div className="mt-6">
        <Titulo>Compartidos por día</Titulo>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={d.dias.map(x => ({ dia: diaCorto(x.dia), app: x.app, web: x.toques - x.app }))} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2A2A3A" vertical={false} />
            <XAxis dataKey="dia" tick={{ fill: '#A0A0B0', fontSize: 9 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
            <YAxis tick={{ fill: '#A0A0B0', fontSize: 9 }} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip
              contentStyle={{ background: '#1C1C27', border: '1px solid #2A2A3A', borderRadius: 8, color: '#fff', fontSize: 12 }}
              cursor={{ fill: 'rgba(255,253,2,0.04)' }}
            />
            <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="app" name="App" stackId="t" fill="#FFFD02" />
            <Bar dataKey="web" name="Web" stackId="t" fill="#A855F7" />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        <div>
          <Titulo>Qué se comparte más</Titulo>
          {d.tipos.length === 0 ? <p className="text-xs text-[#A0A0B0]">Todavía no hay compartidos.</p> : (
            <div className="space-y-2.5">
              {d.tipos.map(t => (
                <div key={t.tipo} className="text-xs">
                  <div className="flex justify-between text-white mb-1">
                    <span>{nombre(NOMBRE_DE_TIPO, t.tipo)}</span>
                    <span className="tabular-nums font-semibold">
                      {numero(t.toques)} <span className="text-[#A0A0B0] font-normal">· {numero(t.app)} en la app</span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded bg-[#1C1C27]">
                    <div className="h-full rounded bg-[#FFFD02]/70" style={{ width: `${(t.toques / maxTipo) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <Titulo>Por qué red</Titulo>
          {d.redes.length === 0 ? <p className="text-xs text-[#A0A0B0]">Todavía no hay compartidos.</p> : (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[#A0A0B0]">
                  <th className="font-semibold text-left py-1.5">Red</th>
                  <th className="font-semibold text-right py-1.5">Compartidos</th>
                  <th className="font-semibold text-right py-1.5">Visitas</th>
                  <th className="font-semibold text-right py-1.5">Registros</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {d.redes.map(r => (
                  <tr key={r.red} className="border-t border-[#2A2A3A] text-white">
                    <td className="py-2">{nombre(NOMBRE_DE_RED, r.red)}</td>
                    <td className="py-2 text-right">{numero(r.toques)}</td>
                    <td className="py-2 text-right">{numero(r.visitas)}</td>
                    <td className="py-2 text-right">{numero(r.registros)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-[10px] text-[#A0A0B0] mt-3">
            Instagram y “Descargar imagen” comparten sólo la imagen, sin link: no pueden traer visitas medidas.
          </p>
        </div>
      </div>

      <div className="mt-6">
        <Titulo>Top 10 — quiénes trajeron más gente nueva</Titulo>
        <p className="text-[10px] text-[#A0A0B0] -mt-2 mb-3">
          Desde que se mide, por registros y después por personas que entraron sin tener la sesión iniciada.
        </p>
        {d.top.length === 0 ? <p className="text-xs text-[#A0A0B0]">Todavía nadie trajo gente nueva.</p> : (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[#A0A0B0]">
                <th className="font-semibold text-left py-1.5 w-8">#</th>
                <th className="font-semibold text-left py-1.5">Usuario</th>
                <th className="font-semibold text-right py-1.5">Registros</th>
                <th className="font-semibold text-right py-1.5">Personas</th>
                <th className="font-semibold text-right py-1.5">Visitas</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {d.top.map((u, i) => (
                <tr key={u.username ?? i} className="border-t border-[#2A2A3A] text-white">
                  <td className="py-2 text-zinc-600 font-bold">{i + 1}</td>
                  <td className="py-2">
                    <Link prefetch={false} href={`/usuario/${u.username}`} target="_blank" className="font-medium hover:text-[#FFFD02]">
                      @{u.username ?? '—'}
                    </Link>
                  </td>
                  <td className="py-2 text-right font-bold text-[#FFFD02]">{numero(u.registros)}</td>
                  <td className="py-2 text-right">{numero(u.personas)}</td>
                  <td className="py-2 text-right">{numero(u.visitas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Bloque>
  )
}
