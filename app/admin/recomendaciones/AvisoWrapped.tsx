'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, Calculator, Check, Clock, Loader2, Send } from 'lucide-react'
import type {
  EnvioWrapped, ResumenAvisoWrapped, WrappedAvisoEstado, WrappedSimulacion,
} from '@/app/api/admin/wrapped/route'

/**
 * "Ya está tu resumen": el aviso del Wrapped (lib/wrapped-aviso.ts).
 *
 * A quien tiene 5 o más vistas en el año le sale solo el 1/12 a las 19. Al
 * resto (tiene Wrapped por lo que calificó o agregó a "Ver después") sólo le
 * sale con el botón de acá, que pide confirmar. Nadie lo recibe dos veces.
 */

const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })

const n = (x: number) => x.toLocaleString('es-AR')

function Tanda({ titulo, r }: { titulo: string; r: ResumenAvisoWrapped }) {
  return (
    <div className="rounded-lg bg-[#0A0A0F] border border-[#2A2A3A] p-3 text-xs space-y-1">
      <p className="text-white font-semibold">{titulo}</p>
      <p className="text-zinc-300">
        Le llega a <span className="text-white font-bold tabular-nums">{n(r.personas)}</span> personas
        ({n(r.mensajes)} aparatos)
      </p>
      <p className="text-[#A0A0B0]">
        Con Wrapped {n(r.conWrapped)} · sin la app {n(r.sinAparato)} · aviso apagado {n(r.apagada)} · ya
        avisados {n(r.yaAvisados)}
      </p>
    </div>
  )
}

export function AvisoWrapped({ recargar }: { recargar: number }) {
  const [estado, setEstado] = useState<WrappedAvisoEstado | null>(null)
  const [sim, setSim] = useState<WrappedSimulacion | null>(null)
  const [ocupado, setOcupado] = useState<'simular' | 'enviar' | null>(null)
  const [enviado, setEnviado] = useState<ResumenAvisoWrapped | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function cargar() {
    try {
      const res = await fetch('/api/admin/wrapped', { cache: 'no-store' })
      if (res.ok) setEstado(await res.json())
    } catch { /* se reintenta al refrescar la página */ }
  }

  useEffect(() => { void cargar() }, [recargar])

  async function pedir(accion: 'simular' | 'enviar') {
    setOcupado(accion)
    setError(null)
    try {
      const res = await fetch('/api/admin/wrapped', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message ?? `Error ${res.status}`)
      if (accion === 'simular') setSim(data as WrappedSimulacion)
      else {
        setEnviado(data as ResumenAvisoWrapped)
        setSim(null)
        void cargar()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo.')
    } finally {
      setOcupado(null)
    }
  }

  function enviar() {
    const cuantos = sim ? ` a ${n(sim.resto.personas)} personas` : ''
    if (!window.confirm(`¿Mandar el aviso del Wrapped${cuantos} con menos de 5 vistas? No se puede deshacer.`)) return
    void pedir('enviar')
  }

  const abierto = estado?.anioAbierto != null

  return (
    <section className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-white">Aviso del Wrapped</p>
        <p className="text-xs text-[#A0A0B0] flex items-center gap-1.5">
          <Clock size={13} /> 5+ vistas: solo, el 1/12 a las 19 · el resto: a mano
        </p>
      </div>

      <p className="text-xs text-[#A0A0B0] leading-relaxed">
        &quot;Ya está tu resumen 🎬&quot;, una vez por persona y año, a quien tiene Wrapped, la app y no apagó
        &quot;Tu resumen semanal&quot;. A quien tiene 5 o más vistas en el año le sale solo el día que abre; al resto
        (tiene Wrapped por lo que calificó o agregó a &quot;Ver después&quot;) sólo con el botón de abajo, desde
        que abre el Wrapped.
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void pedir('simular')}
          disabled={ocupado !== null}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#2A2A3A] text-sm text-zinc-300 hover:text-white disabled:opacity-40"
        >
          {ocupado === 'simular' ? <Loader2 size={14} className="animate-spin" /> : <Calculator size={14} />}
          Calcular a quién le llega
        </button>
        <button
          type="button"
          onClick={enviar}
          disabled={ocupado !== null || !abierto}
          title={abierto ? undefined : 'Se puede desde que abre el Wrapped (1/12)'}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FFFD02] text-black text-sm font-semibold disabled:opacity-40"
        >
          {ocupado === 'enviar' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          Mandar al resto (menos de 5 vistas)
        </button>
      </div>
      {!abierto && estado && (
        <p className="text-[11px] text-[#A0A0B0]">El envío a mano se habilita cuando abre el Wrapped, el 1/12.</p>
      )}

      {sim && (
        <div className="grid sm:grid-cols-2 gap-2">
          <Tanda titulo={`5 o más vistas en ${sim.anio} (sale solo)`} r={sim.vistas} />
          <Tanda titulo="Menos de 5 vistas (a mano)" r={sim.resto} />
        </div>
      )}

      {enviado && (
        <p className={`text-xs flex items-start gap-1.5 ${enviado.saltada ? 'text-amber-300' : 'text-sky-300'}`}>
          {enviado.saltada ? <AlertCircle size={13} className="shrink-0 mt-0.5" /> : <Check size={13} className="shrink-0 mt-0.5" />}
          {enviado.saltada ??
            `Enviado a ${n(enviado.personas)} personas: ${n(enviado.enviados)} de ${n(enviado.mensajes)} aceptadas por Expo${enviado.fallidos > 0 ? `, ${n(enviado.fallidos)} fallaron` : ''}.`}
        </p>
      )}

      {error && (
        <p className="text-xs text-red-300 flex items-start gap-1.5">
          <AlertCircle size={13} className="shrink-0 mt-0.5" /> {error}
        </p>
      )}

      {estado && estado.historial.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-[#A0A0B0] border-b border-[#2A2A3A]">
                <th className="text-left font-medium py-2 pr-3">Envío</th>
                <th className="text-left font-medium py-2 px-2">Fecha</th>
                <th className="text-right font-medium py-2 px-2">Enviadas</th>
                <th className="text-right font-medium py-2 px-2">Fallaron</th>
                <th className="text-right font-medium py-2 px-2">Abiertas</th>
              </tr>
            </thead>
            <tbody>
              {estado.historial.map((e: EnvioWrapped) => (
                <tr key={e.id} className="border-b border-[#2A2A3A]/60 last:border-0">
                  <td className="py-2 pr-3 text-white">{e.cuerpo}</td>
                  <td className="py-2 px-2 text-zinc-400 tabular-nums whitespace-nowrap">{fecha(e.creadoEn)}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-zinc-300">
                    {e.enviados ?? '—'}<span className="text-zinc-600"> / {e.destinatarios}</span>
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-zinc-300">
                    {e.fallidos ?? '—'}
                    {e.recibosPendientes && <span className="block text-[10px] text-zinc-500">recibos pendientes</span>}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-zinc-300">{e.abiertas}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
