'use client'

import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import type {
  CaminoPermiso,
  EmbudoOnboarding,
  MedicionApp,
  Provisional,
  VistosPlataforma,
} from '@/app/api/admin/app-medicion/route'
import { HoraCalculo } from '@/app/admin/_components/HoraCalculo'

/**
 * Lo nuevo de la app: embudo de onboarding por flujo, notificaciones y modo
 * deslizar. Los datos salen de `/api/admin/app-medicion`.
 *
 * "Personas" son instalaciones de la app o navegadores (`anon_id`), no
 * cuentas: el onboarding y los pedidos de permiso pasan antes de que se sepa
 * bien quién es. Cada bloque dice desde cuándo hay datos; los que son la foto
 * de hoy (tokens, interruptores) lo dicen también.
 */

export const numero = (n: number) => n.toLocaleString('es-AR')
const pct = (v: number | null) => (v === null ? '—' : `${v.toLocaleString('es-AR')}%`)
const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-AR')

export function Bloque({ titulo, subtitulo, children }: { titulo: string; subtitulo: ReactNode; children: ReactNode }) {
  return (
    <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5">
      <h2 className="text-sm font-semibold text-white mb-1">{titulo}</h2>
      <p className="text-xs text-[#A0A0B0] mb-5">{subtitulo}</p>
      {children}
    </div>
  )
}

function Desde({ desde, ultimo }: { desde: string | null; ultimo?: string | null }) {
  if (!desde) return <>Todavía no hay datos</>
  return (
    <>
      Se mide desde el {fecha(desde)}
      {ultimo && <> · último dato el {fecha(ultimo)}</>}
    </>
  )
}

export function Cifra({ label, valor, detalle }: { label: string; valor: ReactNode; detalle?: ReactNode }) {
  return (
    <div className="rounded-xl border border-[#2A2A3A] bg-[#0A0A0F] p-4">
      <p className="text-[11px] uppercase tracking-wide text-[#A0A0B0]">{label}</p>
      <p className="text-2xl font-bold text-white tabular-nums mt-1">{valor}</p>
      {detalle && <p className="text-[11px] text-zinc-500 mt-1">{detalle}</p>}
    </div>
  )
}

/** Un porcentaje sobre los que vieron el cartel, con la cantidad al lado. */
function Sobre({ n, de, tono }: { n: number; de: number; tono: string }) {
  return (
    <>
      <span className={`font-semibold ${tono}`}>{pct(de ? Math.round(n / de * 1000) / 10 : null)}</span>
      <span className="text-zinc-600 text-[11px] ml-1">({numero(n)})</span>
    </>
  )
}

/**
 * El pedido de notificaciones por camino: el onboarding y los momentos en
 * contexto de la 1.0.16. Vieron → tocaron → activaron, más los que no
 * respondieron, que en el onboarding eran la mayoría.
 */
function TablaCaminos({ caminos, provisional }: { caminos: CaminoPermiso[]; provisional: Provisional }) {
  return (
    <div className="overflow-x-auto mb-5">
      <p className="text-xs font-semibold text-white mb-2">Pedido de notificaciones por camino</p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[11px] uppercase tracking-wide text-[#A0A0B0] border-b border-[#2A2A3A]">
            <th className="text-left font-medium py-2 pr-3">Camino</th>
            <th className="text-right font-medium py-2 px-2">Lo vieron</th>
            <th className="text-right font-medium py-2 px-2">Activar</th>
            <th className="text-right font-medium py-2 px-2">Activaron</th>
            <th className="text-right font-medium py-2 px-2">“Ahora no”</th>
            <th className="text-right font-medium py-2 pl-2">Sin responder</th>
          </tr>
        </thead>
        <tbody>
          {caminos.map(c => (
            <tr key={c.clave} className="border-b border-[#2A2A3A]/60 last:border-0">
              <td className="py-2 pr-3 text-white">{c.nombre}</td>
              <td className="py-2 px-2 text-right tabular-nums text-zinc-300">{numero(c.vieron)}</td>
              <td className="py-2 px-2 text-right tabular-nums"><Sobre n={c.tocaron} de={c.vieron} tono="text-white" /></td>
              <td className="py-2 px-2 text-right tabular-nums"><Sobre n={c.activaron} de={c.vieron} tono="text-emerald-400" /></td>
              <td className="py-2 px-2 text-right tabular-nums"><Sobre n={c.ahoraNo} de={c.vieron} tono="text-amber-300" /></td>
              <td className="py-2 pl-2 text-right tabular-nums"><Sobre n={c.sinResponder} de={c.vieron} tono="text-zinc-400" /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[10px] text-[#A0A0B0] mt-2 leading-relaxed">
        Activar = tocaron el botón (en iPhone con permiso provisional, “Que suenen”; si estaba bloqueado, “Abrir
        ajustes”). Activaron = terminaron con el permiso dado. Sin responder = lo vieron y no tocaron nada. Sobre
        instalaciones distintas; una misma instalación puede ver un camino más de una vez.
      </p>
      <p className="text-[11px] text-[#A0A0B0] mt-3">
        <span className="text-white font-semibold">iPhone, permiso provisional:</span>{' '}
        {numero(provisional.loTienen)} lo recibieron · {numero(provisional.normales)} pasaron a notificaciones
        normales · {numero(provisional.desactivadas)} las desactivaron
      </p>
    </div>
  )
}

/** Las cuatro celdas de una plataforma en la tabla de vistos. */
function CeldasVistos({ v, total }: { v: VistosPlataforma; total?: boolean }) {
  const fuerte = total ? 'font-semibold text-white' : 'text-zinc-300'
  return (
    <>
      <td className={`py-2 px-2 text-right tabular-nums border-l border-[#2A2A3A] ${fuerte}`}>{numero(v.cargados)}</td>
      <td className={`py-2 px-2 text-right tabular-nums ${fuerte}`}>{numero(v.vistos)}</td>
      <td className="py-2 px-2 text-right tabular-nums text-zinc-400">{numero(v.reusados)}</td>
      <td className="py-2 px-2 text-right tabular-nums text-emerald-400 font-semibold">{pct(v.pct)}</td>
    </>
  )
}

/**
 * Anuncios vistos (`ad_visto`, la impresión que contó Google) contra
 * cargados, por lugar y plataforma, desde el primer día completo con vistos.
 */
function TablaVistos({ an }: { an: MedicionApp['anuncios'] }) {
  const hoy = new Date()
  const arranca = an.vistosDesde ? new Date(an.vistosDesde) : null
  return (
    <div className="mt-6">
      <p className="text-xs font-semibold text-white mb-1">Vistos sobre cargados</p>
      {!arranca || an.vistos.length === 0 ? (
        <p className="text-xs text-[#A0A0B0] py-3">
          {arranca && arranca > hoy
            ? <>La comparación arranca el {fecha(an.vistosDesde!)}, el primer día completo con vistos.</>
            : <>Sin datos todavía: los vistos llegan desde la app 1.0.21.</>}
        </p>
      ) : (
        <>
          <p className="text-[11px] text-[#A0A0B0] mb-3">Desde el {fecha(an.vistosDesde!)}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-[#A0A0B0]">
                  <th className="text-left font-medium pt-1 pr-3" rowSpan={2}>Lugar</th>
                  <th className="text-center font-medium pt-1 px-2 border-l border-[#2A2A3A]" colSpan={4}>Android</th>
                  <th className="text-center font-medium pt-1 px-2 border-l border-[#2A2A3A]" colSpan={4}>iOS</th>
                </tr>
                <tr className="text-[11px] uppercase tracking-wide text-[#A0A0B0] border-b border-[#2A2A3A]">
                  {['android', 'ios'].map(p => (
                    <Fragment key={p}>
                      <th className="text-right font-medium py-2 px-2 border-l border-[#2A2A3A]">Cargados</th>
                      <th className="text-right font-medium py-2 px-2">Vistos</th>
                      <th className="text-right font-medium py-2 px-2">Reusados</th>
                      <th className="text-right font-medium py-2 px-2">% vistos</th>
                    </Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {an.vistos.map(l => (
                  <tr key={l.ubicacion} className="border-b border-[#2A2A3A]/60">
                    <td className="py-2 pr-3 text-white">{l.nombre}</td>
                    <CeldasVistos v={l.android} />
                    <CeldasVistos v={l.ios} />
                  </tr>
                ))}
                <tr className="border-t border-[#2A2A3A]">
                  <td className="py-2 pr-3 text-white font-semibold">Total</td>
                  <CeldasVistos v={an.vistosTotal.android} total />
                  <CeldasVistos v={an.vistosTotal.ios} total />
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-[#A0A0B0] mt-3 leading-relaxed">
            Vistos = Google contó la impresión de un anuncio que se cargó en ese lugar. Reusados = se cargó para otro
            lugar, no se llegó a ver ahí y se vio en este (sólo iPhone desde la 1.0.22). % vistos = (vistos + reusados)
            sobre cargados; en un lugar puede pasar de 100% por los reusados que recibe, en el total no. Los cargados
            incluyen versiones anteriores a la 1.0.21, que no mandan vistos: el porcentaje sale un poco de menos
            mientras queden usuarios en esas versiones.
          </p>
        </>
      )}
    </div>
  )
}

const ORIGENES: Record<string, string> = {
  que_ver: 'Qué ver',
  home: 'Home',
  wrapped: 'el Wrapped',
  lista: 'una lista',
  lista_watched: 'Ya vi',
  lista_watchlist: 'Para ver',
  lista_favorites: 'Me gusta',
}

const decimal = (n: number | null) => n?.toLocaleString('es-AR') ?? '—'

/** Si con los botones se califica más o menos que cuando deslizar guardaba. */
function ComparacionModoDeslizar({ filas }: { filas: MedicionApp['deslizar']['comparacion'] }) {
  return (
    <div className="mb-6">
      <p className="text-xs font-semibold text-white mb-1">Antes y después del cambio (1.0.32)</p>
      {!filas ? (
        <p className="text-xs text-[#A0A0B0] py-3">Falta correr supabase-modo-deslizar-2027-01.sql.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-[#A0A0B0] border-b border-[#2A2A3A]">
                  <th className="text-left font-medium py-2 pr-3">Dónde</th>
                  <th className="text-right font-medium py-2 px-2">Personas</th>
                  <th className="text-right font-medium py-2 px-2">Tarjetas</th>
                  <th className="text-right font-medium py-2 px-2">Por persona y día</th>
                  <th className="text-right font-medium py-2 px-2">Marcadas c/100</th>
                  <th className="text-right font-medium py-2 pl-2">Calificaciones c/100</th>
                </tr>
              </thead>
              <tbody>
                {filas.map(f => (
                  <tr key={f.clave} className="border-b border-[#2A2A3A]/60 last:border-0 align-top">
                    <td className="py-2 pr-3 text-white">
                      {f.nombre}
                      {f.marcas.length > 0 && (
                        <span className="block text-[11px] text-[#A0A0B0] mt-0.5">
                          {f.marcas.map(m => `${m.nombre} ${numero(m.veces)}`).join(' · ')}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums text-zinc-400">{numero(f.personas)}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-zinc-400">{numero(f.tarjetas)}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-white font-semibold">{decimal(f.porDia)}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-white font-semibold">{decimal(f.marcadas)}</td>
                    <td className="py-2 pl-2 text-right tabular-nums text-emerald-400 font-semibold">{decimal(f.calificaciones)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-[#A0A0B0] mt-3 leading-relaxed">
            Antes = los 30 días previos al cambio; ahora = los últimos 30. Para comparar, mirá Marcadas: tarjetas con
            algo marcado. Calificaciones cuenta cada botón y las estrellas, y ahora una tarjeta puede sumar varias;
            antes sumaba una sola (las estrellas de antes no se contaban aparte). De las listas no hay datos de antes.
          </p>
        </>
      )}
    </div>
  )
}

/** Si el anuncio del modo deslizar espanta: cuántos lo pasaron y cuántos se fueron ahí. */
function TablaEnDeslizar({ filas }: { filas: MedicionApp['anuncios']['enDeslizar'] }) {
  return (
    <div className="mt-6">
      <p className="text-xs font-semibold text-white mb-1">El anuncio del modo deslizar</p>
      {!filas ? (
        <p className="text-xs text-[#A0A0B0] py-3">Falta correr supabase-panel-anuncio-deslizar-2027-01.sql.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-[#A0A0B0] border-b border-[#2A2A3A]">
                  <th className="text-left font-medium py-2 pr-3">Sistema</th>
                  <th className="text-right font-medium py-2 px-2">Vistos</th>
                  <th className="text-right font-medium py-2 px-2">Lo pasaron</th>
                  <th className="text-right font-medium py-2 px-2">Con el botón</th>
                  <th className="text-right font-medium py-2 px-2">Salieron ahí</th>
                  <th className="text-right font-medium py-2 pl-2">% salieron</th>
                </tr>
              </thead>
              <tbody>
                {filas.map(f => (
                  <tr key={f.plataforma} className="border-b border-[#2A2A3A]/60 last:border-0">
                    <td className="py-2 pr-3 text-white">{f.plataforma === 'ios' ? 'iOS' : 'Android'}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-zinc-400">{numero(f.vistos)}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-white font-semibold">{numero(f.pasaron)}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-zinc-400">{numero(f.conBoton)}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-white font-semibold">{numero(f.salieron)}</td>
                    <td className="py-2 pl-2 text-right tabular-nums text-emerald-400 font-semibold">{pct(f.pctSalieron)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-[#A0A0B0] mt-3 leading-relaxed">
            Últimos 30 días, en veces y no en personas. Salieron ahí = cerraron el modo deslizar con el anuncio en
            pantalla. Los vistos que no lo pasaron ni salieron son, sobre todo, los que cerraron la app en ese momento.
          </p>
        </>
      )}
    </div>
  )
}

function TablaListasPerfil({ filas }: { filas: MedicionApp['listasPerfil'] }) {
  if (!filas) return <p className="text-xs text-[#A0A0B0] py-3">Falta correr supabase-panel-listas-perfil-2027-01.sql.</p>
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-[#A0A0B0] border-b border-[#2A2A3A]">
              <th className="text-left font-medium py-2 pr-3">Perfil</th>
              <th className="text-right font-medium py-2 px-2">Vistas</th>
              <th className="text-right font-medium py-2 px-2">Personas</th>
              <th className="text-right font-medium py-2 px-2">Una lista</th>
              <th className="text-right font-medium py-2 px-2">“Ver todas”</th>
              <th className="text-right font-medium py-2 px-2">“Creá tu primera”</th>
              <th className="text-right font-medium py-2 pl-2">% tocaron</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(f => (
              <tr key={String(f.propio)} className="border-b border-[#2A2A3A]/60 last:border-0">
                <td className="py-2 pr-3 text-white">{f.propio ? 'El propio' : 'De otros'}</td>
                <td className="py-2 px-2 text-right tabular-nums text-white font-semibold">{numero(f.vistas)}</td>
                <td className="py-2 px-2 text-right tabular-nums text-zinc-400">{numero(f.personas)}</td>
                <td className="py-2 px-2 text-right tabular-nums text-zinc-300">{numero(f.listas)}</td>
                <td className="py-2 px-2 text-right tabular-nums text-zinc-300">{numero(f.verTodas)}</td>
                <td className="py-2 px-2 text-right tabular-nums text-zinc-300">{numero(f.crear)}</td>
                <td className="py-2 pl-2 text-right tabular-nums text-emerald-400 font-semibold">{pct(f.pctTocaron)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] text-[#A0A0B0] mt-3 leading-relaxed">
        Vista = un segundo en pantalla, una por perfil cada media hora. % tocaron = personas que tocaron algo sobre las
        que lo vieron. Llega desde la app 1.0.32.
      </p>
    </>
  )
}

function TablaCompatibilidad({ filas }: { filas: MedicionApp['compatibilidad'] }) {
  if (!filas) return <p className="text-xs text-[#A0A0B0] py-3">Falta correr supabase-panel-compatibilidad-2027-01.sql.</p>
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-[#A0A0B0] border-b border-[#2A2A3A]">
              <th className="text-left font-medium py-2 pr-3">Qué vieron</th>
              <th className="text-right font-medium py-2 px-2">Veces</th>
              <th className="text-right font-medium py-2 px-2">Personas</th>
              <th className="text-right font-medium py-2 px-2">Sin seguirla todavía</th>
              <th className="text-right font-medium py-2 px-2">La siguieron</th>
              <th className="text-right font-medium py-2 pl-2">% siguieron</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(f => (
              <tr key={f.con} className="border-b border-[#2A2A3A]/60 last:border-0">
                <td className="py-2 pr-3 text-white">{f.con === 'porcentaje' ? '“Coinciden en un X%”' : '“Califiquen más…”'}</td>
                <td className="py-2 px-2 text-right tabular-nums text-white font-semibold">{numero(f.vistas)}</td>
                <td className="py-2 px-2 text-right tabular-nums text-zinc-400">{numero(f.personas)}</td>
                <td className="py-2 px-2 text-right tabular-nums text-zinc-300">{numero(f.sinSeguir)}</td>
                <td className="py-2 px-2 text-right tabular-nums text-zinc-300">{numero(f.siguieron)}</td>
                <td className="py-2 pl-2 text-right tabular-nums text-emerald-400 font-semibold">{pct(f.pctSiguieron)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] text-[#A0A0B0] mt-3 leading-relaxed">
        Cuenta una vez por perfil cada media hora. % siguieron = la siguieron desde ese perfil después de verlo, sobre las
        veces que lo vio alguien que todavía no la seguía. Llega desde la app 1.0.32.
      </p>
    </>
  )
}

/** Una barra horizontal: el ancho es el porcentaje sobre el primer paso. */
function Barra({ valor }: { valor: number | null }) {
  return (
    <div className="h-2 rounded-full bg-[#2A2A3A] overflow-hidden">
      <div className="h-full rounded-full bg-[#FFFD02]" style={{ width: `${Math.min(100, valor ?? 0)}%` }} />
    </div>
  )
}

function Embudo({ flujo }: { flujo: EmbudoOnboarding }) {
  const vacio = flujo.pasos.every(p => p.personas === 0)
  return (
    <div className="rounded-xl border border-[#2A2A3A] bg-[#0A0A0F] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <p className="text-sm font-semibold text-white">{flujo.titulo}</p>
        <p className="text-[11px] text-[#A0A0B0]"><Desde desde={flujo.desde} ultimo={flujo.ultimo} /></p>
      </div>
      {vacio ? (
        <p className="text-xs text-[#A0A0B0] py-3">
          {flujo.clave === 'web_corto'
            ? 'Sin datos todavía: llegan con el primer registro en la web.'
            : 'Sin datos todavía: llegan con la versión de la app que trae este flujo.'}
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-[#A0A0B0] border-b border-[#2A2A3A]">
              <th className="text-left font-medium py-2 pr-3">Paso</th>
              <th className="font-medium py-2 px-2 w-1/3" />
              <th className="text-right font-medium py-2 px-2">Llegaron</th>
              <th className="text-right font-medium py-2 px-2">%</th>
              <th className="text-right font-medium py-2 pl-2">Saltearon acá</th>
            </tr>
          </thead>
          <tbody>
            {flujo.pasos.map((p, i) => (
              <tr key={p.nombre} className="border-b border-[#2A2A3A]/60 last:border-0">
                <td className="py-2 pr-3 text-white whitespace-nowrap">
                  <span className="text-zinc-500 tabular-nums mr-1.5">{i + 1}.</span>{p.nombre}
                </td>
                <td className="py-2 px-2"><Barra valor={p.pct} /></td>
                <td className="py-2 px-2 text-right tabular-nums text-zinc-300">{numero(p.personas)}</td>
                <td className="py-2 px-2 text-right tabular-nums text-white font-semibold">{pct(p.pct)}</td>
                <td className="py-2 pl-2 text-right tabular-nums text-amber-300">
                  {p.saltearon > 0 ? numero(p.saltearon) : <span className="text-zinc-600">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {flujo.saltosSinPaso > 0 && (
        <p className="text-[11px] text-zinc-500 mt-2">
          {numero(flujo.saltosSinPaso)} saltearon en un paso que este flujo no tiene.
        </p>
      )}
    </div>
  )
}

export function AppMedicionPanel({ recarga }: { recarga: number }) {
  const [datos, setDatos] = useState<MedicionApp | null>(null)
  const [recibidoEn, setRecibidoEn] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    fetch('/api/admin/app-medicion', { cache: 'no-store' })
      .then(async res => {
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json.message ?? `Error ${res.status}`)
        if (vivo) { setDatos(json as MedicionApp); setRecibidoEn(Date.now()); setError(null) }
      })
      .catch(e => { if (vivo) setError(e instanceof Error ? e.message : 'No se pudo cargar') })
    return () => { vivo = false }
  }, [recarga])

  if (error) {
    return (
      <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5 text-sm text-red-300 flex items-center gap-2">
        <AlertTriangle size={15} /> Medición de la app: {error}
      </div>
    )
  }
  if (!datos) {
    return (
      <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5 text-sm text-[#A0A0B0] flex items-center gap-2">
        <Loader2 size={15} className="animate-spin" /> Cargando la medición de la app…
      </div>
    )
  }

  const { onboarding, notificaciones: n, deslizar: d, anuncios: an, listasPerfil, compatibilidad } = datos

  return (
    <>
      <Bloque
        titulo="Embudo de onboarding"
        subtitulo="Personas (instalaciones o navegadores) que vieron cada paso, por flujo. Los flujos viejos aparecen mientras sigan llegando datos (últimos 30 días)."
      >
        <div className="-mt-3 mb-5"><HoraCalculo calculadoEn={datos.calculadoEn} recibidoEn={recibidoEn} /></div>
        <div className="space-y-4">
          {onboarding.map(f => <Embudo key={f.clave} flujo={f} />)}
        </div>
      </Bloque>

      <Bloque
        titulo="Notificaciones"
        subtitulo={<>Permiso: <Desde desde={n.permisoDesde} /> · tokens e interruptores: foto de hoy</>}
      >
        <TablaCaminos caminos={n.caminos} provisional={n.provisional} />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Cifra
            label="Usuarios con token"
            valor={numero(n.usuariosConToken)}
            detalle={
              n.instalacionesActivas !== null
                ? <>
                    {pct(n.instalacionesActivas ? Math.round(n.usuariosConToken / n.instalacionesActivas * 1000) / 10 : null)}
                    {' '}de {numero(n.instalacionesActivas)} instalaciones activas en 30 días
                    {n.instalacionesConSesion !== null && <> ({numero(n.instalacionesConSesion)} con sesión)</>}
                    {' '}· {numero(n.aparatosConToken)} aparatos
                    {n.instalacionesDesde &&
                      <> · instalaciones medidas desde el {fecha(n.instalacionesDesde)}</>}
                  </>
                : <>{numero(n.aparatosConToken)} aparatos · falta la función admin_app_uso</>
            }
          />
          {n.interruptores.map(i => (
            <Cifra
              key={i.clave}
              label={`Apagaron “${i.nombre}”`}
              valor={numero(i.apagados)}
              detalle={<>{numero(i.apagadosConToken)} de los {numero(n.usuariosConToken)} con token · sobre {numero(n.perfiles)} perfiles</>}
            />
          ))}
        </div>
      </Bloque>

      <Bloque titulo="Modo deslizar" subtitulo={<Desde desde={d.desde} />}>
        {d.personas === 0 ? (
          <p className="text-xs text-[#A0A0B0] py-3">
            Sin datos todavía: llegan con la versión de la app que trae el modo deslizar.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
              {d.aperturas.map(a => (
                <Cifra
                  key={a.origen}
                  label={`Abrieron desde ${ORIGENES[a.origen] ?? a.origen}`}
                  valor={numero(a.personas)}
                  detalle={`${numero(a.veces)} ${a.veces === 1 ? 'vez' : 'veces'}`}
                />
              ))}
              <Cifra
                label="Tarjetas por persona"
                valor={d.tarjetasPromedio?.toLocaleString('es-AR') ?? '—'}
                detalle={<>promedio · mediana {d.tarjetasMediana?.toLocaleString('es-AR') ?? '—'} · {numero(d.personas)} personas</>}
              />
            </div>

            <ComparacionModoDeslizar filas={d.comparacion} />

            <p className="text-xs font-semibold text-white mb-1">Hasta la 1.0.31, cuando deslizar guardaba</p>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-[#A0A0B0] border-b border-[#2A2A3A]">
                  <th className="text-left font-medium py-2 pr-3">Acción</th>
                  <th className="font-medium py-2 px-2 w-1/2" />
                  <th className="text-right font-medium py-2 px-2">Veces</th>
                  <th className="text-right font-medium py-2 pl-2">%</th>
                </tr>
              </thead>
              <tbody>
                {d.acciones.map(a => (
                  <tr key={a.accion} className="border-b border-[#2A2A3A]/60 last:border-0">
                    <td className="py-2 pr-3 text-white">{a.nombre}</td>
                    <td className="py-2 px-2"><Barra valor={a.pct} /></td>
                    <td className="py-2 px-2 text-right tabular-nums text-zinc-300">{numero(a.veces)}</td>
                    <td className="py-2 pl-2 text-right tabular-nums text-white font-semibold">{pct(a.pct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[10px] text-[#A0A0B0] mt-3 leading-relaxed">
              Tarjetas por persona = las que pasó en Qué ver desde siempre, sobre todos los que entraron (quien entró y
              no pasó ninguna cuenta como cero). El reparto cuenta todas las acciones; se deshicieron {numero(d.deshechas)}.
            </p>
          </>
        )}
      </Bloque>

      <Bloque titulo="Listas en el perfil" subtitulo="El carrusel “Listas de [nombre]” · últimos 30 días">
        <TablaListasPerfil filas={listasPerfil} />
      </Bloque>

      <Bloque titulo="Compatibilidad en el perfil de otros" subtitulo="El cartel “Coinciden en un X%” · últimos 30 días">
        <TablaCompatibilidad filas={compatibilidad} />
      </Bloque>

      <Bloque
        titulo="Anuncios por lugar"
        subtitulo={<>Últimos 30 días · <Desde desde={an.desde} /></>}
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-[#A0A0B0] border-b border-[#2A2A3A]">
              <th className="text-left font-medium py-2 pr-3">Lugar</th>
              <th className="text-right font-medium py-2 px-2">Cargados</th>
              <th className="text-right font-medium py-2 px-2">Android / iOS</th>
              <th className="text-right font-medium py-2 px-2">Sin relleno</th>
              <th className="text-right font-medium py-2 px-2">Errores</th>
              <th className="text-right font-medium py-2 pl-2">% cargados</th>
            </tr>
          </thead>
          <tbody>
            {an.lugares.map(l => (
              <tr key={l.ubicacion} className="border-b border-[#2A2A3A]/60 last:border-0">
                <td className="py-2 pr-3 text-white">{l.nombre}</td>
                <td className="py-2 px-2 text-right tabular-nums text-white font-semibold">{numero(l.cargados)}</td>
                <td className="py-2 px-2 text-right tabular-nums text-zinc-400">{numero(l.android)} / {numero(l.ios)}</td>
                <td className="py-2 px-2 text-right tabular-nums text-zinc-400">{numero(l.sinRelleno)}</td>
                <td className="py-2 px-2 text-right tabular-nums text-zinc-400">{numero(l.errores)}</td>
                <td className="py-2 pl-2 text-right tabular-nums text-emerald-400 font-semibold">{pct(l.pct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[10px] text-[#A0A0B0] mt-3 leading-relaxed">
          Cargados = anuncios que llegaron para ese lugar (en la ficha o al pie de una pantalla, puede que no se haya llegado a verlos). Sin relleno = AdMob no tenía uno para mostrar;
          errores = el pedido falló (red, tiempo agotado). El lugar viaja desde la app 1.0.16
          {an.sinLugar > 0 && <>; {numero(an.sinLugar)} cargados de versiones anteriores no lo dicen y no están en la tabla</>}.
        </p>

        <TablaVistos an={an} />
        <TablaEnDeslizar filas={an.enDeslizar} />
      </Bloque>
    </>
  )
}
