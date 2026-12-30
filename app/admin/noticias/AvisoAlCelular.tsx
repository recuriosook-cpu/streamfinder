'use client'

import { useEffect, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import { AVISOS_ENCENDIDOS, diaArgentina, fechaLarga, type NoticiaAdmin, type ResultadoAviso } from '@/lib/noticias'
import { Bloque, mensaje, pedir } from './_partes'

const NO_SALIO: Record<Exclude<ResultadoAviso, 'enviado'>, string> = {
  apagado: 'No se mandó: los avisos de noticias están apagados.',
  dia_ocupado: 'No se mandó: ese día ya había salido el aviso de otra noticia.',
  vieja: 'No se mandó: habían pasado más de 3 horas desde que salió la noticia.',
}

/** La casilla del aviso, o cómo le fue si ya salió. `sale`: la fecha elegida; `null` si se publica ahora. */
export function AvisoAlCelular({ avisar, onCambio, guardada, sale }: {
  avisar: boolean; onCambio: (avisar: boolean) => void; guardada: NoticiaAdmin | null; sale: string | null
}) {
  const [hoy, setHoy] = useState<{ cuerpo: string; creadoEn: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dia] = useState(() => diaArgentina(Date.now()))
  const aviso = guardada?.aviso ?? null
  const cerrado = guardada?.avisoCerrado ?? false
  const saleHoy = !sale || diaArgentina(sale) === dia

  useEffect(() => {
    if (!avisar || cerrado) return
    let vivo = true
    pedir<{ recomendacionHoy: { cuerpo: string; creadoEn: string } | null }>('/api/admin/noticias?avisos')
      .then(d => { if (vivo) { setHoy(d.recomendacionHoy); setError(null) } })
      .catch(e => { if (vivo) setError(mensaje(e)) })
    return () => { vivo = false }
  }, [avisar, cerrado])

  return (
    <Bloque titulo="Aviso al celular">
      {cerrado ? (
        <p className="text-sm text-[#A0A0B0]">
          {!aviso ? 'Salió sin aviso.'
            : aviso.resultado !== 'enviado' ? NO_SALIO[aviso.resultado]
            : `Aviso para ${aviso.destinatarios.toLocaleString('es-AR')} celulares: ${(aviso.enviados ?? 0).toLocaleString('es-AR')} enviados, ${aviso.abiertas.toLocaleString('es-AR')} abiertos.`}
        </p>
      ) : (
        <>
          <label className={`flex items-start gap-3 ${AVISOS_ENCENDIDOS ? 'cursor-pointer' : 'opacity-60'}`}>
            <input type="checkbox" checked={avisar} disabled={!AVISOS_ENCENDIDOS} onChange={e => onCambio(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#FFFD02]" />
            <span>
              <span className="block text-sm font-semibold text-white">Mandar un aviso cuando salga</span>
              <span className="mt-0.5 block text-xs text-[#A0A0B0]">
                {AVISOS_ENCENDIDOS
                  ? 'A quienes usan la app en castellano. Uno por día como máximo; no cuenta para el tope semanal de recomendaciones.'
                  : 'Apagado hasta que la app muestre las noticias.'}
              </span>
            </span>
          </label>
          {avisar && error && <p role="alert" className="text-sm text-red-300">No se pudo revisar si hoy ya mandaste una recomendación: {error}</p>}
          {avisar && !error && (saleHoy ? hoy && (
            <p role="alert" className="flex gap-2 text-sm text-amber-300">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              Hoy ya mandaste una recomendación: «{hoy.cuerpo}» ({fechaLarga(hoy.creadoEn)}). Con esta, la gente recibe dos avisos tuyos en el día.
            </p>
          ) : (
            <p className="text-xs text-[#A0A0B0]">Si ese día mandás también una recomendación, la gente recibe los dos avisos.</p>
          ))}
        </>
      )}
    </Bloque>
  )
}
