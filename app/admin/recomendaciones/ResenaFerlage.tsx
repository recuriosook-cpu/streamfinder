'use client'

import { useMemo, useState } from 'react'
import { AlertCircle, Check, FlaskConical, Loader2, MessageSquareQuote, Send } from 'lucide-react'
import type { NotificarEstado, ResenaFerlage } from '@/app/api/admin/recomendaciones/notificar/route'

/**
 * "Reseña de Ferlage": el segundo tipo de envío. Se elige una reseña de
 * @Ferlageok y se escriben título y texto (castellano y, opcionales, inglés y portugués).
 * Va por el mismo `/api/admin/recomendaciones/notificar` con
 * `tipo: 'resena'`: mismo límite de 3 por semana, mismo historial, mismo
 * interruptor "Recomendaciones de Ferlage" en la app. Al tocarla abre la ficha.
 */

type Respuesta = {
  id: number
  prueba: boolean
  titulo: string
  cuerpo: string
  destinatarios: number
  enviados: number
  fallidos: number
  tokensBorrados: number
}

const ZONA = 'America/Argentina/Buenos_Aires'

const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { timeZone: ZONA, day: 'numeric', month: 'numeric' })

const dia = (iso: string) => {
  const d = new Date(iso)
  const fechaAr = d.toLocaleDateString('es-AR', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'numeric' })
  const hora = d.toLocaleTimeString('es-AR', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false })
  return `${fechaAr} a las ${hora}`
}

const input =
  'w-full bg-[#0A0A0F] border border-[#2A2A3A] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-[#FFFD02]/60'

function nombre(r: ResenaFerlage) {
  return r.title ?? `${r.mediaType === 'movie' ? 'Película' : 'Serie'} ${r.tmdbId}`
}

function Campo({
  etiqueta, valor, onChange, max, placeholder, multilinea, disabled,
}: {
  etiqueta: string
  valor: string
  onChange: (v: string) => void
  max: number
  placeholder?: string
  multilinea?: boolean
  disabled?: boolean
}) {
  return (
    <label className="block">
      <span className="text-xs text-[#A0A0B0] flex justify-between">
        {etiqueta}
        <span className={valor.length > max ? 'text-red-400' : 'text-zinc-600'}>{valor.length}/{max}</span>
      </span>
      {multilinea ? (
        <textarea
          className={`${input} mt-1.5 min-h-[72px] resize-y`}
          value={valor}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
        />
      ) : (
        <input
          className={`${input} mt-1.5`}
          value={valor}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
        />
      )}
    </label>
  )
}

export function EnviarResena({
  estado,
  onEnviado,
}: {
  estado: NotificarEstado | null
  onEnviado: () => void
}) {
  const [resenaId, setResenaId] = useState('')
  const [titulo, setTitulo] = useState('')
  const [texto, setTexto] = useState('')
  const [tituloEn, setTituloEn] = useState('')
  const [textoEn, setTextoEn] = useState('')
  const [tituloPt, setTituloPt] = useState('')
  const [textoPt, setTextoPt] = useState('')

  const [confirmando, setConfirmando] = useState(false)
  const [enviando, setEnviando] = useState<'real' | 'prueba' | null>(null)
  const [hecho, setHecho] = useState<Respuesta | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [excedido, setExcedido] = useState(false)

  const resena = useMemo(
    () => estado?.resenas.find(r => r.id === resenaId) ?? null,
    [estado, resenaId]
  )

  if (!estado || !estado.disponible) return null

  const agotado = estado.usadosSemana >= estado.limite || excedido
  const yaEnviada = hecho !== null && !hecho.prueba
  const largoOk = titulo.length <= 120 && texto.length <= 300 && tituloEn.length <= 120 && textoEn.length <= 300
    && tituloPt.length <= 120 && textoPt.length <= 300
  // En portugués, los dos o ninguno: si no, saldría mitad en inglés.
  const ptAMedias = (tituloPt.trim() === '') !== (textoPt.trim() === '')
  const completo = !!resena && titulo.trim() !== '' && texto.trim() !== '' && largoOk && !ptAMedias
  const bloqueado = enviando !== null || yaEnviada

  function cambiar<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v)
      // Cambió lo que se manda: la confirmación y el "Enviada" ya no valen.
      setConfirmando(false)
      setHecho(null)
    }
  }

  async function enviar(prueba: boolean) {
    if (!resena) return
    setEnviando(prueba ? 'prueba' : 'real')
    setError(null)
    try {
      const res = await fetch('/api/admin/recomendaciones/notificar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: 'resena', resenaId: resena.id, titulo, texto, tituloEn, textoEn, tituloPt, textoPt,
          prueba, forzar: !prueba && agotado,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status === 429 && data.limiteSuperado && !prueba) {
        setExcedido(true)
        return
      }
      if (!res.ok) {
        const libre = data.proximoLibre ? ` Vuelve a quedar dentro del límite el ${dia(data.proximoLibre)}.` : ''
        throw new Error((data.message ?? `Error ${res.status}`) + libre)
      }
      setHecho(data as Respuesta)
      onEnviado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar.')
    } finally {
      setEnviando(null)
    }
    setConfirmando(false)
  }

  return (
    <section className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5 space-y-4">
      <div className="flex items-start gap-3">
        <MessageSquareQuote size={16} className="text-[#FFFD02] shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-white">Reseña de Ferlage</p>
          <p className="text-[11px] text-[#A0A0B0] mt-0.5">
            Una notificación con una de tus reseñas. Al tocarla abre la ficha. Cuenta en el límite de{' '}
            {estado.limite} por semana (van {estado.usadosSemana}) y no le llega a quien apagó
            &quot;Recomendaciones de Ferlage&quot;.
          </p>
        </div>
      </div>

      <label className="block">
        <span className="text-xs text-[#A0A0B0]">Reseña</span>
        <select
          className={`${input} mt-1.5`}
          value={resenaId}
          onChange={e => cambiar(setResenaId)(e.target.value)}
          disabled={enviando !== null}
        >
          <option value="">Elegí una reseña…</option>
          {estado.resenas.map(r => (
            <option key={r.id} value={r.id}>
              {nombre(r)} · {fechaCorta(r.creadaEn)}{r.rating != null ? ` · ★ ${r.rating}` : ''}
            </option>
          ))}
        </select>
      </label>

      {resena && (
        <div className="rounded-xl border border-[#2A2A3A] bg-[#0A0A0F] px-3.5 py-2.5 text-xs text-zinc-400">
          <a href={`/${resena.mediaType}/${resena.tmdbId}`} target="_blank" className="text-white hover:underline">
            {nombre(resena)}
          </a>
          <p className="mt-1 line-clamp-3 whitespace-pre-line">{resena.body}</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-wide text-[#A0A0B0]">Castellano</p>
          <Campo etiqueta="Título" valor={titulo} onChange={cambiar(setTitulo)} max={120} disabled={enviando !== null} />
          <Campo etiqueta="Texto" valor={texto} onChange={cambiar(setTexto)} max={300} multilinea disabled={enviando !== null} />
        </div>
        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-wide text-[#A0A0B0]">Inglés (opcional)</p>
          <Campo etiqueta="Title" valor={tituloEn} onChange={cambiar(setTituloEn)} max={120}
            placeholder={titulo || 'Si queda vacío, va el de castellano'} disabled={enviando !== null} />
          <Campo etiqueta="Text" valor={textoEn} onChange={cambiar(setTextoEn)} max={300} multilinea
            placeholder={texto || 'Si queda vacío, va el de castellano'} disabled={enviando !== null} />
        </div>
        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-wide text-[#A0A0B0]">Portugués (opcional)</p>
          <Campo etiqueta="Título" valor={tituloPt} onChange={cambiar(setTituloPt)} max={120}
            placeholder={tituloEn || 'Si queda vacío, va el de inglés'} disabled={enviando !== null} />
          <Campo etiqueta="Texto" valor={textoPt} onChange={cambiar(setTextoPt)} max={300} multilinea
            placeholder={textoEn || 'Si queda vacío, va el de inglés'} disabled={enviando !== null} />
          {ptAMedias && <p className="text-[11px] text-amber-300">Completá el título y el texto, o dejá los dos vacíos.</p>}
        </div>
      </div>

      {agotado && !yaEnviada && (
        <p className="text-xs text-amber-300 flex items-start gap-1.5">
          <AlertCircle size={13} className="shrink-0 mt-0.5" />
          Ya mandaste {Math.max(estado.usadosSemana, estado.limite)} en los últimos 7 días. Podés mandar igual: te lo
          vuelve a preguntar.
          {estado.proximoLibre && <> Vuelve a quedar dentro del límite el {dia(estado.proximoLibre)}.</>}
        </p>
      )}

      {hecho && (
        <p className={`text-xs flex items-start gap-1.5 ${hecho.prueba ? 'text-sky-300' : 'text-emerald-300'}`}>
          <Check size={13} className="shrink-0 mt-0.5" />
          {hecho.prueba ? (
            <span>
              Prueba enviada: {hecho.enviados} de {hecho.destinatarios} aceptadas por Expo
              {hecho.fallidos > 0 && <>, {hecho.fallidos} fallaron</>}
              {hecho.tokensBorrados > 0 && <>, {hecho.tokensBorrados} tokens borrados</>}.
            </span>
          ) : (
            <span>
              Se está mandando a {hecho.destinatarios} aparatos. Tarda un par de minutos y sigue aunque cierres esta
              página: actualizá para ver cómo va en &quot;Notificaciones enviadas&quot;.
            </span>
          )}
        </p>
      )}

      {error && (
        <p className="text-xs text-red-300 flex items-start gap-1.5">
          <AlertCircle size={13} className="shrink-0 mt-0.5" /> {error}
        </p>
      )}

      {confirmando ? (
        <div className="rounded-lg border border-[#FFFD02]/30 bg-[#FFFD02]/5 p-3 space-y-2.5">
          <p className={`text-sm ${agotado ? 'text-amber-200' : 'text-white'}`}>
            {agotado ? `Ya mandaste ${Math.max(estado.usadosSemana, estado.limite)} esta semana. ¿Enviar igual?` : '¿Mandar la notificación?'}{' '}
            Le llega a <span className="font-bold">{estado.aparatos}</span> {estado.aparatos === 1 ? 'aparato' : 'aparatos'} y
            no se puede deshacer.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void enviar(false)}
              disabled={enviando !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FFFD02] text-black text-sm font-semibold disabled:opacity-40"
            >
              {enviando === 'real' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {agotado ? 'Sí, enviar igual' : 'Sí, enviar'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmando(false)}
              disabled={enviando !== null}
              className="px-3.5 py-2 rounded-lg text-sm text-zinc-400 hover:text-white"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setConfirmando(true)}
            disabled={!completo || bloqueado || estado.aparatos === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FFFD02] text-black text-sm font-semibold disabled:opacity-40"
          >
            <Send size={14} />
            {yaEnviada ? 'Enviada' : `Enviar a ${estado.aparatos} ${estado.aparatos === 1 ? 'aparato' : 'aparatos'}`}
          </button>
          <button
            type="button"
            onClick={() => void enviar(true)}
            disabled={!completo || enviando !== null || estado.aparatosPrueba === 0}
            title={estado.aparatosPrueba === 0 ? 'Tu usuario no tiene aparatos con notificaciones activadas' : undefined}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#2A2A3A] text-sm text-zinc-300 hover:text-white disabled:opacity-40"
          >
            {enviando === 'prueba' ? <Loader2 size={14} className="animate-spin" /> : <FlaskConical size={14} />}
            Enviarme una de prueba
            <span className="text-[11px] text-zinc-500">
              ({estado.aparatosPrueba} {estado.aparatosPrueba === 1 ? 'aparato' : 'aparatos'})
            </span>
          </button>
        </div>
      )}
    </section>
  )
}
