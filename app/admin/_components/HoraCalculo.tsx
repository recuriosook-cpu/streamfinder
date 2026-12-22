import { AlertTriangle } from 'lucide-react'

/**
 * A qué hora se calculó un bloque de `/admin/metricas` que sale del
 * precálculo (`admin_panel_precalculado`, lib/admin-precalculado.ts).
 *
 * Los crons corren cada hora; si una corrida falla, la fila que queda es la
 * anterior y el panel la sigue mostrando. Pasadas `VIEJA_MIN` sin un cálculo
 * nuevo se avisa en ámbar, para que no se lean como de ahora números de hace
 * horas.
 *
 * `calculadoEn` en `null` es que no había nada en la tabla y salió en vivo.
 */

/** Una corrida por hora más el margen de una que falle. */
const VIEJA_MIN = 2 * 60 + 10

const ZONA = 'America/Argentina/Buenos_Aires'

function cuando(iso: string, ahora: number): string {
  const fecha = new Date(iso)
  const hora = fecha.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: ZONA })
  const dia = (d: Date) => d.toLocaleDateString('es-AR', { timeZone: ZONA })
  if (dia(fecha) === dia(new Date(ahora))) return `hoy a las ${hora}`
  const ayer = new Date(ahora - 86_400_000)
  if (dia(fecha) === dia(ayer)) return `ayer a las ${hora}`
  return `el ${fecha.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', timeZone: ZONA })} a las ${hora}`
}

/** La más vieja de varias horas: lo que tiene de atrasado el bloque entero. */
export function masVieja(horas: (string | null | undefined)[]): string | null {
  const validas = horas.filter((h): h is string => !!h)
  if (validas.length === 0) return null
  return validas.reduce((a, b) => (new Date(a) < new Date(b) ? a : b))
}

/**
 * `recibidoEn`: cuándo llegó la respuesta (`Date.now()` en el panel al
 * recibirla). Contra eso se mide si el cálculo es viejo, y no contra el
 * render, que tiene que ser puro.
 */
export function HoraCalculo({
  calculadoEn, recibidoEn: ahora,
}: {
  calculadoEn: string | null | undefined
  recibidoEn: number
}) {
  if (calculadoEn === undefined) return null
  if (calculadoEn === null) {
    return <p className="text-[10px] text-zinc-500">Calculado recién, en vivo.</p>
  }

  const minutos = (ahora - new Date(calculadoEn).getTime()) / 60_000
  if (minutos < VIEJA_MIN) {
    return <p className="text-[10px] text-zinc-500">Calculado {cuando(calculadoEn, ahora)} · se recalcula cada hora.</p>
  }

  return (
    <p className="text-[10px] text-amber-300/90 flex items-start gap-1.5">
      <AlertTriangle size={11} className="shrink-0 mt-px" />
      <span>
        Último cálculo bueno: {cuando(calculadoEn, ahora)}. Las corridas siguientes fallaron o no
        corrieron; se muestra este hasta que salga una nueva.
      </span>
    </p>
  )
}
