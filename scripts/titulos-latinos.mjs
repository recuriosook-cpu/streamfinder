// Pasa al latino los títulos y pósters que quedaron guardados en español de España
// (calificaciones, vistas, Ver después, listas, reseñas…). Se puede volver a correr
// cuando haga falta: sólo toca lo que todavía está en español de España.
//
//   node --env-file=.env.local scripts/titulos-latinos.mjs                 cuenta, no cambia nada
//   node --env-file=.env.local scripts/titulos-latinos.mjs --aplicar       respalda y cambia, por tandas
//   node --env-file=.env.local scripts/titulos-latinos.mjs --deshacer=AAAA_MM_DD
//
// --de-cero vuelve a pedirle a TMDB todo (si no, usa lo que ya bajó a la carpeta
// temporal). Si se corta, el mismo comando retoma: --corrida=AAAA_MM_DD si cambió el día.
//
// El respaldo queda en el esquema `respaldo_titulos` (no lo ve la API): una tabla por
// corrida y por tabla, con todas las filas como estaban antes. Necesita la CLI de
// Supabase con la sesión iniciada.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const REF = 'ddoqsdgiggkhbsulxncs'
const KEY = process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY
const DIR = path.join(os.tmpdir(), 'glynbox-titulos-latinos')
const CACHE = path.join(DIR, 'tmdb.ndjson')
const TANDA = 10_000
const RPS = 35

const arg = n => process.argv.find(a => a === `--${n}` || a.startsWith(`--${n}=`))
const valor = n => arg(n)?.split('=')[1]
const CORRIDA = valor('deshacer') ?? valor('corrida') ?? new Date().toLocaleDateString('sv').replaceAll('-', '_')
if (!/^\d{4}_\d\d_\d\d$/.test(CORRIDA)) throw new Error('La corrida va como AAAA_MM_DD')

const base = { tipo: 'x.media_type', id: 'x.media_id', titulo: 'title', poster: 'poster_path', pk: ['id'], persona: 'x.user_id' }
const TABLAS = {
  noticia_etiquetas: { ...base, tipo: 'x.tipo', id: 'x.tmdb_id', titulo: 'nombre', poster: null, pk: ['noticia_id', 'tipo', 'tmdb_id'], persona: null },
  catalogo_llegadas: { ...base, titulo: 'titulo', pk: ['plataforma', 'pais', 'dia', 'media_type', 'media_id'], persona: null },
  list_items: { ...base, persona: '(select l.user_id from public.lists l where l.id = x.list_id)' },
  reviews: { ...base, sinTocarFecha: true },
  season_reviews: { ...base, tipo: "'tv'::text", id: 'x.series_id', titulo: 'series_title', poster: null, sinTocarFecha: true },
  episode_ratings: { ...base, tipo: "'tv'::text", id: 'x.series_id', titulo: 'series_title', poster: null, pk: ['user_id', 'series_id', 'season_number', 'episode_number'], sinTocarFecha: true },
  pinned_favorites: { ...base, pk: ['user_id', 'slot'] },
  favorites: base,
  watchlist: base,
  watch_history: base,
  ratings: base,
  watched: base,
  // Los créditos de famosos: sólo el título, y sólo de lo que ya se consultó por las
  // otras tablas. El resto lo reescribe el cron de famosos.
  famosos_creditos: { ...base, titulo: 'titulo_es', poster: null, pk: ['person_id', 'media_type', 'media_id'], persona: null, sinConsultar: true },
}
/** Ven los títulos en otro idioma: lo suyo no se toca. */
const APARTE = "(select id from public.profiles where (country = 'ES' and country_source = 'manual') or idioma in ('en','pt'))"
const copia = t => `respaldo_titulos.c${CORRIDA}_${t}`

// ── Base ──────────────────────────────────────────────────────────────────────
let nro = 0
async function sql(texto, escribir = false) {
  const f = path.join(DIR, `q${++nro}.sql`)
  fs.writeFileSync(f, texto)
  try {
    for (let v = 1; ; v++) {
      const r = await new Promise(ok => execFile(
        `npx supabase db query ${escribir ? '--yes' : '--read-only'} --remote=${REF} -f "${f}"`,
        { shell: true, maxBuffer: 1 << 28 }, (e, out, err) => ok({ e, out, err })))
      const i = r.out.indexOf('{'), j = i < 0 ? null : JSON.parse(r.out.slice(i, r.out.lastIndexOf('}') + 1))
      if (!r.e && !j?.error) return j?.rows ?? []
      const msg = JSON.stringify(j?.error ?? (r.out + r.err).slice(-400))
      // Lo que escribe no se reintenta solo: cada tanda queda anotada y se retoma.
      if (escribir || v === 3) throw new Error(msg)
      await new Promise(ok => setTimeout(ok, v * 2000))
    }
  } finally { fs.rmSync(f, { force: true }) }
}
const txt = s => `'${String(s).replaceAll("'", "''")}'`

// ── TMDB ──────────────────────────────────────────────────────────────────────
function leerCache() {
  const m = new Map()
  if (arg('de-cero')) fs.rmSync(CACHE, { force: true })
  if (!fs.existsSync(CACHE)) return m
  for (const l of fs.readFileSync(CACHE, 'utf8').split('\n')) {
    try { const [k, v] = JSON.parse(l); m.set(k, v) } catch { /* línea cortada */ }
  }
  return m
}
const nombre = d => (d?.title || d?.name || '').trim()
async function consultar(faltan, cache) {
  if (!KEY) throw new Error('Falta la clave de TMDB: corré con --env-file=.env.local')
  const out = fs.createWriteStream(CACHE, { flags: 'a' })
  out.write('\n')
  const t0 = Date.now()
  let i = 0, n = 0, mal = 0
  const uno = async k => {
    for (let v = 1; v <= 5; v++) {
      try {
        const r = await fetch(`https://api.themoviedb.org/3/${k}?api_key=${KEY}&language=es-MX&append_to_response=translations,images&include_image_language=es-MX`, { signal: AbortSignal.timeout(15000) })
        let f = null
        if (r.status !== 404) {
          if (!r.ok) throw new Error(String(r.status))
          const d = await r.json()
          const es = d.translations?.translations?.find(y => y.iso_639_1 === 'es' && y.iso_3166_1 === 'ES')?.data
          f = {
            s: nombre(d), o: d.original_title ?? d.original_name, l: d.original_language, es: nombre(es),
            // Sólo un póster marcado de México; si no hay, queda el guardado.
            px: d.images?.posters?.find(p => p.iso_639_1 === 'es' && p.iso_3166_1 === 'MX')?.file_path ?? null,
          }
        }
        cache.set(k, f)
        out.write(JSON.stringify([k, f]) + '\n')
        return
      } catch { await new Promise(ok => setTimeout(ok, v * 1000)) }
    }
    mal++
  }
  await Promise.all(Array.from({ length: RPS }, async () => {
    while (i < faltan.length) {
      const j = i++, espera = t0 + j / RPS * 1000 - Date.now()
      if (espera > 0) await new Promise(ok => setTimeout(ok, espera))
      await uno(faltan[j])
      if (++n % 5000 === 0) console.log(`  TMDB ${n} de ${faltan.length} (${Math.round((Date.now() - t0) / 1000)} s, ${mal} fallas)`)
    }
  }))
  await new Promise(ok => out.end(ok))
  if (mal) console.log(`  ${mal} no respondieron: quedan para la próxima corrida`)
}

// ── La cuenta ─────────────────────────────────────────────────────────────────
const norm = s => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** La misma regla que `lib/tmdb-castellano.ts`. */
const latino = v => (!['en', 'es'].includes(v.l) && v.s === v.o && v.es) ? v.es : v.s
function tituloNuevo(v, guardado) {
  const g = guardado.trim(), n = latino(v)
  if (!n || norm(n) === norm(g)) return null
  // Es el de España, o uno en castellano que TMDB tuvo antes. Lo que alguien guardó
  // en otro idioma no se toca.
  return g === (v.es || v.o) || (v.l === 'en' && g !== v.o) ? n : null
}

async function planear() {
  console.log('Leyendo lo guardado…')
  const pares = new Map(), ids = new Set()
  const pedidos = Object.entries(TABLAS).flatMap(([t, c]) => {
    const partes = { watched: 4, ratings: 4, watch_history: 4, watchlist: 3, famosos_creditos: 4 }[t] ?? 1
    return Array.from({ length: partes }, (_, k) => ({ t, c, k, partes }))
  })
  await Promise.all([0, 1, 2].map(async () => {
    for (let p; (p = pedidos.shift());) {
      const { t, c, k, partes } = p
      const [r] = await sql(`select json_agg(distinct jsonb_build_array(${c.tipo}, ${c.id}, x.${c.titulo})) j from public.${t} x
        where ${c.tipo} in ('movie','tv') and x.${c.titulo} is not null and ${c.id} % ${partes} = ${k}${c.persona ? ` and ${c.persona} not in ${APARTE}` : ''}`)
      for (const [tipo, id, ti] of r.j ?? []) {
        const clave = `${tipo}/${id}`
        if (!pares.has(clave)) pares.set(clave, new Set())
        pares.get(clave).add(ti)
        if (!c.sinConsultar) ids.add(clave)
      }
    }
  }))
  const cache = leerCache()
  const faltan = [...ids].filter(k => !cache.has(k) || (cache.get(k) && cache.get(k).px === undefined))
  console.log(`${ids.size} películas y series guardadas; ${faltan.length} por consultar en TMDB`)
  if (faltan.length) await consultar(faltan, cache)
  const titulos = [], posters = []
  for (const [k, ts] of pares) {
    const v = cache.get(k)
    if (!v) continue
    const [tipo, id] = k.split('/')
    for (const t of ts) { const n = tituloNuevo(v, t); if (n) titulos.push(`(${txt(tipo)},${id},${txt(t)},${txt(n)})`) }
    if (v.px) posters.push(`(${txt(tipo)},${id},${txt(v.px)})`)
  }
  return { titulos, posters }
}

// ── Aplicar ───────────────────────────────────────────────────────────────────
async function cargar(tabla, columnas, filas) {
  await sql(`drop table if exists ${tabla}; create table ${tabla} (${columnas});`, true)
  for (let i = 0; i < filas.length; i += 4000) await sql(`insert into ${tabla} values\n${filas.slice(i, i + 4000).join(',\n')}\non conflict do nothing;`, true)
  const [{ n }] = await sql(`select count(*)::int n from ${tabla}`)
  if (n !== filas.length) throw new Error(`${tabla}: se cargaron ${n} de ${filas.length}`)
}

/** De dónde sale, fila por fila, el título y el póster nuevos. */
const conNuevos = (t, c) => `select ${c.pk.map(k => `x.${k} pk_${k}`).join(', ')}, ${c.tipo} tipo, ${c.id} id_tmdb,
    x.${c.titulo} titulo, ${c.poster ? `x.${c.poster}` : 'null::text'} poster,
    ct.nuevo titulo_nuevo, ${c.poster ? 'cp.nuevo' : 'null::text'} poster_nuevo
  from public.${t} x
  left join respaldo_titulos.c${CORRIDA}_cambios_titulo ct on ct.tipo = ${c.tipo} and ct.id = ${c.id} and ct.viejo = x.${c.titulo}${c.persona ? ` and ${c.persona} not in ${APARTE}` : ''}
  ${c.poster ? `left join respaldo_titulos.c${CORRIDA}_cambios_poster cp on cp.tipo = ${c.tipo} and cp.id = ${c.id} and x.${c.poster} like '/%' and cp.nuevo <> x.${c.poster}${c.persona ? ` and ${c.persona} not in ${APARTE}` : ''}` : ''}`

const fecha = (t, c, como) => c.sinTocarFecha ? `alter table public.${t} ${como} trigger ${t}_updated_at;` : ''
const misma = c => `${c.pk.map(k => `x.${k} = b.pk_${k}`).join(' and ')} and ${c.tipo} = b.tipo and ${c.id} = b.id_tmdb`

/** Sólo si la fila sigue como en el respaldo: lo que alguien cambió en el medio no se pisa. */
const aplicarTanda = (t, c, k) => `with u as (
    update public.${t} x set ${c.titulo} = coalesce(b.titulo_nuevo, x.${c.titulo})${c.poster ? `, ${c.poster} = coalesce(b.poster_nuevo, x.${c.poster})` : ''}
    from ${copia(t)} b where b.tanda = ${k} and ${misma(c)} and x.${c.titulo} is not distinct from b.titulo
      ${c.poster ? `and x.${c.poster} is not distinct from b.poster` : ''}
    returning b.titulo_nuevo is not null t, b.poster_nuevo is not null p)
  insert into respaldo_titulos.avance select '${CORRIDA}', '${t}', ${k}, count(*), count(*) filter (where t), count(*) filter (where p), now() from u;`
const deshacerTanda = (t, c, k) => `with u as (
    update public.${t} x set ${c.titulo} = b.titulo${c.poster ? `, ${c.poster} = b.poster` : ''}
    from ${copia(t)} b where b.tanda = ${k} and ${misma(c)} and x.${c.titulo} is not distinct from coalesce(b.titulo_nuevo, b.titulo)
      ${c.poster ? `and x.${c.poster} is not distinct from coalesce(b.poster_nuevo, b.poster)` : ''}
    returning 1), a as (delete from respaldo_titulos.avance where corrida = '${CORRIDA}' and tabla = '${t}' and tanda = ${k})
  select count(*)::int n from u;`
const tx = (t, c, cuerpo) => `begin; set local lock_timeout = '5s'; ${fecha(t, c, 'disable')}\n${cuerpo}\n${fecha(t, c, 'enable')} commit;`

async function aplicar({ titulos, posters }) {
  await sql(`create schema if not exists respaldo_titulos; revoke all on schema respaldo_titulos from public, anon, authenticated;
    create table if not exists respaldo_titulos.avance (corrida text, tabla text, tanda int, filas int, titulos int, posters int, hecha_en timestamptz, primary key (corrida, tabla, tanda));`, true)
  const hay = new Set((await sql(`select tablename from pg_tables where schemaname = 'respaldo_titulos'`)).map(r => r.tablename))
  const listo = hay.has(`c${CORRIDA}_listo`)
  if (listo) console.log(`Ya hay un respaldo de la corrida ${CORRIDA}: sigo desde donde quedó.`)
  else {
    await cargar(`respaldo_titulos.c${CORRIDA}_cambios_titulo`, 'tipo text, id int, viejo text, nuevo text, primary key (tipo, id, viejo)', titulos)
    await cargar(`respaldo_titulos.c${CORRIDA}_cambios_poster`, 'tipo text, id int, nuevo text, primary key (tipo, id)', posters)
    console.log('\nRespaldo:')
    for (const [t, c] of Object.entries(TABLAS)) {
      await sql(`begin; drop table if exists ${copia(t)};
        create table ${copia(t)} as select z.*, case when titulo_nuevo is not null or poster_nuevo is not null then
          ((row_number() over (partition by titulo_nuevo is null and poster_nuevo is null order by ${c.pk.map(k => `pk_${k}`).join(', ')}) - 1) / ${TANDA})::int end tanda
        from (${conNuevos(t, c)}) z;
        create index on ${copia(t)} (tanda) where tanda is not null; analyze ${copia(t)}; commit;`, true)
      const [r] = await sql(`select (select count(*) from ${copia(t)})::int copiadas, (select count(*) from public.${t})::int hay`)
      // Entre una cuenta y la otra la gente sigue usando la app.
      if (r.copiadas < r.hay - 200) throw new Error(`${t}: el respaldo tiene ${r.copiadas} de ${r.hay} filas; no cambio nada`)
      console.log(`  ${t}: ${r.copiadas} filas guardadas`)
    }
    await sql(`create table respaldo_titulos.c${CORRIDA}_listo as select now() en;`, true)
  }
  if (arg('solo-respaldo')) return
  console.log('\nCambios:')
  for (const [t, c] of Object.entries(TABLAS)) {
    const tandas = await sql(`select b.tanda from ${copia(t)} b where b.tanda is not null and not exists
      (select 1 from respaldo_titulos.avance a where a.corrida = '${CORRIDA}' and a.tabla = '${t}' and a.tanda = b.tanda) group by 1 order by 1`)
    for (const [i, { tanda }] of tandas.entries()) {
      await sql(tx(t, c, aplicarTanda(t, c, tanda)), true)
      console.log(`  ${t}: tanda ${i + 1} de ${tandas.length}`)
      await new Promise(ok => setTimeout(ok, 1000))
    }
  }
  await resumen()
}

async function resumen() {
  const r = await sql(`select tabla, sum(filas)::int filas, sum(titulos)::int titulos, sum(posters)::int posters from respaldo_titulos.avance where corrida = '${CORRIDA}' group by 1 order by 2 desc`)
  console.log('\nCambiado:'); console.table(r)
  console.log(`Para deshacer: node --env-file=.env.local scripts/titulos-latinos.mjs --deshacer=${CORRIDA}`)
}

async function deshacer() {
  for (const [t, c] of Object.entries(TABLAS)) {
    const tandas = await sql(`select tanda from respaldo_titulos.avance where corrida = '${CORRIDA}' and tabla = '${t}' order by 1`)
    for (const { tanda } of tandas) {
      await sql(tx(t, c, deshacerTanda(t, c, tanda)), true)
      console.log(`  ${t}: tanda ${tanda + 1} de ${tandas.length} como estaba`)
      await new Promise(ok => setTimeout(ok, 1000))
    }
  }
}

// ── ───────────────────────────────────────────────────────────────────────────
fs.mkdirSync(DIR, { recursive: true })
if (arg('deshacer')) await deshacer()
else {
  const plan = await planear()
  console.log(`\n${plan.titulos.length} títulos en español de España y ${plan.posters.length} películas y series con póster latino.`)
  if (arg('aplicar')) await aplicar(plan)
  else console.log('No se cambió nada. Para cambiar: --aplicar')
}
