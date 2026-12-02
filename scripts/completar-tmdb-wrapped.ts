/**
 * Carga de una vez los datos de TMDB del Wrapped (reparto, director y
 * duración) de todo lo visto en el año. La lógica está en lib/tmdb-wrapped.ts;
 * después sigue /api/cron/tmdb-wrapped cada hora.
 *
 * Antes: correr supabase-tmdb-wrapped-2026-12.sql en Supabase.
 *
 *   npx -y tsx scripts/completar-tmdb-wrapped.ts                 año en curso, todo
 *   npx -y tsx scripts/completar-tmdb-wrapped.ts --anio=2026
 *   npx -y tsx scripts/completar-tmdb-wrapped.ts --max=50        sólo 50 títulos, para probar
 *
 * Se puede cortar y volver a correr: sigue con lo que falta.
 */

import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { completarTmdbWrapped } from '../lib/tmdb-wrapped'

try {
  process.loadEnvFile(resolve(process.cwd(), '.env.local'))
} catch {
  console.error('No encontré .env.local: corré el script desde la carpeta del repo.')
  process.exit(1)
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const clave = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROLE
if (!url || !clave || !process.env.NEXT_PUBLIC_TMDB_API_KEY) {
  console.error('Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE o NEXT_PUBLIC_TMDB_API_KEY en .env.local.')
  process.exit(1)
}

const arg = (nombre: string) => process.argv.find(a => a.startsWith(`--${nombre}=`))?.split('=')[1]
const anio = Number(arg('anio')) || new Date(Date.now() - 3 * 60 * 60 * 1000).getUTCFullYear()
const max = Number(arg('max')) || undefined
const admin = createClient(url, clave, { auth: { persistSession: false } })
const inicio = Date.now()

completarTmdbWrapped(admin, {
  anio,
  maxTitulos: max,
  maxTemporadas: max,
  alAvanzar: r => {
    console.log(
      `${anio} · títulos ${r.guardados} guardados (${r.noExisten} no están en TMDB, ${r.fallaron} fallaron)` +
      ` · temporadas ${r.temporadas - r.temporadasFallaron}/${r.temporadas}` +
      ` · ${Math.round((Date.now() - inicio) / 1000)} s`,
    )
  },
}).then(r => {
  console.log(`Listo en ${Math.round((Date.now() - inicio) / 1000)} s:`, JSON.stringify(r))
}).catch(err => {
  console.error('Falló:', (err as Error).message)
  process.exit(1)
})
