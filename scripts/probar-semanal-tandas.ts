/**
 * Pruebas de "Tu resumen semanal" por tandas (lib/resumen-semanal.ts).
 *
 *   npx -y tsx scripts/probar-semanal-tandas.ts --simular
 *       Sólo lectura: elige para dos tandas de 400 personas reales, sin anotar
 *       ni mandar nada, y dice cuánto tardó cada una y qué les tocaría.
 *
 *   npx -y tsx scripts/probar-semanal-tandas.ts --usuario=Ferlageok
 *       Una corrida de prueba de punta a punta, sólo para esa persona y sin el
 *       tope de 3 notificaciones: le llega la push de verdad. Después revisa
 *       que una segunda llamada no le mande otra, que el turno no se pueda
 *       tomar dos veces y que reservar de nuevo no anote a nadie. Al final
 *       borra la reserva de la prueba, así el viernes puede tocarle ese título
 *       y la prueba no cuenta para su tope. La fila de push_envios queda, como
 *       `prueba`, en el historial del panel.
 *
 * Necesita supabase-semanal-por-tandas-2026-11.sql corrido en Supabase.
 */

import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { probarCorridaPorTandas, seguirCorrida, simularTandas } from '../lib/resumen-semanal'

try {
  process.loadEnvFile(resolve(process.cwd(), '.env.local'))
} catch {
  console.error('No encontré .env.local: corré el script desde la carpeta del repo.')
  process.exit(1)
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const clave = process.env.SUPABASE_SERVICE_ROLE
if (!url || !clave || !process.env.NEXT_PUBLIC_TMDB_API_KEY) {
  console.error('Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE o NEXT_PUBLIC_TMDB_API_KEY en .env.local.')
  process.exit(1)
}
const admin = createClient(url, clave, { auth: { persistSession: false } })

function ok(condicion: boolean, texto: string) {
  console.log(`${condicion ? 'OK   ' : 'FALLA'} ${texto}`)
  if (!condicion) process.exitCode = 1
}

async function simular() {
  const r = await simularTandas(admin)
  console.log(`Personas con aparato: ${r.total}`)
  for (const t of r.tandas) {
    console.log(`Tanda desde ${t.desde}: ${t.personas} personas en ${t.segundos.toFixed(1)} s`, JSON.stringify(t.contadores))
  }
}

async function probar(usuario: string) {
  const { data: perfil, error } = await admin.from('profiles').select('id, username').eq('username', usuario).single()
  if (error || !perfil) throw new Error(`No encontré a @${usuario}: ${error?.message}`)

  const r1 = await probarCorridaPorTandas(admin, [perfil.id], { ignorarTope: true })
  console.log('Primera llamada:', JSON.stringify(r1))
  const envioId = r1.envioId!
  ok(r1.terminada, 'la corrida quedó terminada')
  ok(r1.total === 1 && r1.revisados === 1, 'revisó a una sola persona')
  ok(r1.destinatarios > 0 && r1.enviados === r1.destinatarios, `mandó ${r1.enviados} de ${r1.destinatarios} mensajes`)

  const r2 = await seguirCorrida(admin, envioId, { soloUsuarios: [perfil.id], ignorarTope: true })
  console.log('Segunda llamada:', r2.saltada)
  ok(!!r2.saltada && r2.enviados === r1.enviados, 'la segunda llamada no mandó nada más')

  const { data: fila } = await admin
    .from('push_envios')
    .select('cuerpo, destinatarios, enviados, fallidos, tickets, recibos_revisados_en')
    .eq('id', envioId)
    .single()
  console.log('Fila en push_envios:', JSON.stringify({ ...fila, tickets: Array.isArray(fila?.tickets) ? `${fila.tickets.length} tickets` : fila?.tickets }))
  ok(!!fila && !/Armando|Empezando|Enviando/.test(fila.cuerpo), `quedó registrada: "${fila?.cuerpo}"`)
  ok(!!fila && Array.isArray(fila.tickets) && fila.tickets.length === r1.enviados, 'los tickets quedaron para revisar los recibos')

  const { data: reservas } = await admin
    .from('push_semanal_enviados')
    .select('id, user_id, media_type, tmdb_id, motivo, plataforma, cuerpo, aparatos')
    .eq('envio_id', envioId)
  ok((reservas ?? []).length === 1, 'una sola reserva en la corrida')
  const reserva = (reservas ?? [])[0]
  if (reserva) console.log('Le tocó:', reserva.cuerpo)

  // El turno: la corrida terminada no se puede tomar; una abierta, una sola vez.
  const { data: t0 } = await admin.rpc('semanal_tomar', { p_envio: envioId, p_segundos: 30 })
  ok((t0 ?? []).length === 0, 'una corrida terminada no se puede volver a tomar')

  // Reservar otra vez a la misma persona en la misma corrida, con otro título: no anota.
  if (reserva) {
    const { data: otra, error: e } = await admin.rpc('semanal_reservar', {
      p_envio: envioId,
      p_filas: [{ ...reserva, id: undefined, tmdb_id: reserva.tmdb_id + 1_000_000 }],
    })
    ok(!e && (otra ?? []).length === 0, 'no se puede anotar dos veces a la misma persona en la misma corrida')
  }

  // Una corrida abierta de mentira (sin personas) para probar el turno.
  const { data: abierta } = await admin
    .from('push_envios')
    .insert({ tipo: 'semanal', prueba: true, titulo: 'Prueba del turno', cuerpo: 'Prueba del turno', url: '/', destinatarios: 0 })
    .select('id')
    .single()
  if (abierta) {
    await admin.from('push_semanal_corridas').insert({ envio_id: abierta.id })
    const [a, b] = await Promise.all([
      admin.rpc('semanal_tomar', { p_envio: abierta.id, p_segundos: 30 }),
      admin.rpc('semanal_tomar', { p_envio: abierta.id, p_segundos: 30 }),
    ])
    ok((a.data ?? []).length + (b.data ?? []).length === 1, 'dos pedidos del turno a la vez: sólo uno lo obtiene')
    const r3 = await seguirCorrida(admin, abierta.id, { soloUsuarios: [] })
    ok(r3.saltada === 'Otra invocación está trabajando con esta corrida.', 'con el turno tomado, otra invocación no trabaja')
    await admin.from('push_envios').delete().eq('id', abierta.id)
  }

  // Se borra la reserva: el viernes le puede tocar ese título y no suma a su tope.
  await admin.from('push_semanal_enviados').delete().eq('envio_id', envioId)
  console.log(`Prueba lista. Envío ${envioId} (prueba) en el historial del panel.`)
}

const usuario = process.argv.find(a => a.startsWith('--usuario='))?.slice(10)
const tarea = process.argv.includes('--simular') ? simular() : usuario ? probar(usuario) : null
if (!tarea) {
  console.error('Usá --simular o --usuario=<nombre>.')
  process.exit(1)
}
tarea.catch(err => {
  console.error(err)
  process.exit(1)
})
