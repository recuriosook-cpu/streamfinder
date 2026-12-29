'use client'

import { useState, useRef } from 'react'
import { useRouter } from '@/components/useRouter'
import Link from '@/components/Enlace'
import Papa from 'papaparse'
import JSZip from 'jszip'
import { createClient } from '@/lib/supabase'
import { Upload, CheckCircle, AlertCircle, Loader2, Film, Star, Bookmark, FileText, ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { tieneLink } from '@/lib/sin-links'
import { useIdioma, useTr } from '@/components/useIdioma'
import { idiomaTmdb, type Idioma } from '@/lib/idioma'

const TMDB_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY

/**
 * Marca de lo que entra por el importador. Los triggers de puntos la ven y no
 * suman: importar no es mirar. Ver supabase-puntos-etapa2-2026-09.sql.
 */
const ORIGEN = 'letterboxd'

// ── Types ────────────────────────────────────────────────────────────────────

interface LbWatched   { Date: string; Name: string; Year: string; 'Letterboxd URI': string; Rating?: string }
interface LbRating    { Date: string; Name: string; Year: string; 'Letterboxd URI': string; Rating: string }
interface LbWatchlist { Date: string; Name: string; Year: string; 'Letterboxd URI': string }
interface LbReview    { Date: string; Name: string; Year: string; 'Letterboxd URI': string; Rating: string; Review: string }

interface ParsedFiles {
  watched:   LbWatched[]
  ratings:   LbRating[]
  watchlist: LbWatchlist[]
  reviews:   LbReview[]
}

interface ImportResult {
  watchedImported: number
  ratingsImported: number
  watchlistImported: number
  reviewsImported: number
  notFound: string[]
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)) }

function parseCSV<T>(text: string): T[] {
  const result = Papa.parse<T>(text, { header: true, skipEmptyLines: true })
  return result.data
}

async function searchTMDB(name: string, year: string, idioma: Idioma): Promise<{ id: number; title: string; poster_path: string | null } | null> {
  if (!TMDB_KEY) return null
  try {
    const q = encodeURIComponent(name)
    const url = `https://api.themoviedb.org/3/search/movie?api_key=${TMDB_KEY}&language=${idiomaTmdb(idioma)}&query=${q}&year=${year}&page=1`
    const res = await fetch(url)
    if (!res.ok) return null
    const data = await res.json()
    const first = data.results?.[0]
    if (!first) {
      // Retry without year constraint
      const url2 = `https://api.themoviedb.org/3/search/movie?api_key=${TMDB_KEY}&language=${idiomaTmdb(idioma)}&query=${q}&page=1`
      const res2 = await fetch(url2)
      if (!res2.ok) return null
      const data2 = await res2.json()
      return data2.results?.[0] ?? null
    }
    return first
  } catch { return null }
}

// ── Main component ────────────────────────────────────────────────────────────

export default function ImportarPage() {
  const router = useRouter()
  const idioma = useIdioma()
  const t = useTr()
  const supabase = useRef(createClient()).current

  const [files, setFiles] = useState<{ [k: string]: File | null }>({
    watched: null, ratings: null, watchlist: null, reviews: null,
  })
  const [dragOver, setDragOver] = useState<string | null>(null)
  const [zipError, setZipError] = useState<string | null>(null)
  const [phase, setPhase] = useState<'idle' | 'processing' | 'done'>('idle')
  const [progress, setProgress] = useState(0)
  const [total, setTotal] = useState(0)
  const [log, setLog] = useState<string[]>([])
  const [result, setResult] = useState<ImportResult | null>(null)
  const logRef = useRef<HTMLDivElement>(null)

  const FILE_TYPES = [
    { key: 'watched',   label: 'watched.csv',   icon: <Film size={16} />,     desc: t('Películas vistas', 'Filmes vistos', 'Watched movies') },
    { key: 'ratings',   label: 'ratings.csv',   icon: <Star size={16} />,     desc: t('Calificaciones', 'Notas', 'Ratings') },
    { key: 'watchlist', label: 'watchlist.csv',  icon: <Bookmark size={16} />, desc: t('Lista para ver', 'Lista para ver', 'Watchlist') },
    { key: 'reviews',   label: 'reviews.csv',    icon: <FileText size={16} />, desc: t('Reseñas escritas', 'Resenhas escritas', 'Written reviews') },
  ]

  function addLog(msg: string) {
    setLog(prev => [...prev.slice(-99), msg])
    setTimeout(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' }) }, 50)
  }

  function handleFile(key: string, file: File) {
    if (!file.name.endsWith('.csv')) return
    setFiles(prev => ({ ...prev, [key]: file }))
  }

  /**
   * El ZIP tal cual lo manda Letterboxd, sin descomprimir: en el celular (y
   * desde la app, que abre esta página) descomprimir y subir cuatro archivos
   * de a uno era donde la gente abandonaba. Se toman los cuatro CSV de la
   * raíz del ZIP; `likes/`, `lists/` y los demás no se usan.
   */
  async function handleZip(file: File) {
    setZipError(null)
    try {
      const zip = await JSZip.loadAsync(file)
      const found: { [k: string]: File | null } = { watched: null, ratings: null, watchlist: null, reviews: null }
      for (const key of Object.keys(found)) {
        const entry = zip.file(`${key}.csv`)
        if (entry) found[key] = new File([await entry.async('string')], `${key}.csv`, { type: 'text/csv' })
      }
      if (!Object.values(found).some(Boolean)) {
        setZipError(t('Ese ZIP no tiene los archivos de Letterboxd (watched.csv, ratings.csv…).', 'Esse ZIP não tem os arquivos do Letterboxd (watched.csv, ratings.csv…).', "That ZIP doesn't contain the Letterboxd files (watched.csv, ratings.csv…)."))
        return
      }
      setFiles(found)
    } catch {
      setZipError(t('No pudimos abrir el ZIP. Probá de nuevo o subí los CSV sueltos.', 'Não conseguimos abrir o ZIP. Tente de novo ou envie os CSV avulsos.', "We couldn't open the ZIP. Try again or upload the CSV files separately."))
    }
  }

  function handleDrop(key: string, e: React.DragEvent) {
    e.preventDefault(); setDragOver(null)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(key, file)
  }

  const hasAnyFile = Object.values(files).some(Boolean)

  async function runImport() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { router.push('/auth'); return }

    setPhase('processing')
    setLog([])
    setResult(null)

    // Parse all uploaded files
    const parsed: ParsedFiles = { watched: [], ratings: [], watchlist: [], reviews: [] }
    for (const key of ['watched', 'ratings', 'watchlist', 'reviews'] as const) {
      const file = files[key]
      if (!file) continue
      const text = await file.text()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      parsed[key] = parseCSV<any>(text)
      addLog(`📄 ${key}.csv: ${parsed[key].length} ${t('registros encontrados', 'registros encontrados', 'records found')}`)
    }

    const totalItems = parsed.watched.length + parsed.ratings.length + parsed.watchlist.length + parsed.reviews.length
    setTotal(totalItems)
    if (totalItems === 0) { addLog(t('❌ No se encontraron registros en los archivos.', '❌ Nenhum registro encontrado nos arquivos.', '❌ No records found in the files.')); setPhase('idle'); return }

    // Deduplicate by title+year — build a TMDB cache to avoid re-searching
    const tmdbCache = new Map<string, { id: number; title: string; poster_path: string | null } | null>()
    const notFound: string[] = []
    let done = 0

    const res: ImportResult = { watchedImported: 0, ratingsImported: 0, watchlistImported: 0, reviewsImported: 0, notFound: [] }

    async function getTmdb(name: string, year: string) {
      const key = `${name}::${year}`
      if (tmdbCache.has(key)) return tmdbCache.get(key)!
      await sleep(250)
      const found = await searchTMDB(name, year, idioma)
      tmdbCache.set(key, found)
      return found
    }

    // ── watched ──────────────────────────────────────────────────────────────
    for (const row of parsed.watched) {
      done++; setProgress(done)
      const movie = await getTmdb(row.Name, row.Year)
      if (!movie) { notFound.push(`${row.Name} (${row.Year})`); addLog(`⚠ ${t('No encontrada', 'Não encontrado', 'Not found')}: ${row.Name} (${row.Year})`); continue }
      const { error } = await supabase.from('watched').upsert({
        user_id: user.id, media_id: movie.id, media_type: 'movie',
        title: movie.title ?? row.Name, poster_path: movie.poster_path ?? null,
        watched_at: new Date().toISOString(),
        origen: ORIGEN,
      }, { onConflict: 'user_id,media_id,media_type' })
      if (!error) { res.watchedImported++; addLog(`✓ Visto: ${movie.title ?? row.Name}`) }
    }

    // ── ratings ───────────────────────────────────────────────────────────────
    for (const row of parsed.ratings) {
      if (!row.Rating) continue
      done++; setProgress(done)
      const movie = await getTmdb(row.Name, row.Year)
      if (!movie) { notFound.push(`${row.Name} (${row.Year})`); continue }
      const rating = Math.max(0.5, Math.min(5, parseFloat(row.Rating)))
      if (isNaN(rating)) continue
      const { error } = await supabase.from('ratings').upsert({
        user_id: user.id, media_id: movie.id, media_type: 'movie',
        title: movie.title ?? row.Name, poster_path: movie.poster_path ?? null,
        rating, rated_at: new Date().toISOString(),
      }, { onConflict: 'user_id,media_id,media_type' })
      if (!error) { res.ratingsImported++; addLog(`★ ${t('Calificada', 'Com nota', 'Rated')}: ${movie.title ?? row.Name} — ${rating}/5`) }
    }

    // ── watchlist ─────────────────────────────────────────────────────────────
    for (const row of parsed.watchlist) {
      done++; setProgress(done)
      const movie = await getTmdb(row.Name, row.Year)
      if (!movie) { notFound.push(`${row.Name} (${row.Year})`); continue }
      const { error } = await supabase.from('watchlist').upsert({
        user_id: user.id, media_id: movie.id, media_type: 'movie',
        title: movie.title ?? row.Name, poster_path: movie.poster_path ?? null,
        added_at: new Date().toISOString(),
        origen: ORIGEN,
      }, { onConflict: 'user_id,media_id,media_type' })
      if (!error) { res.watchlistImported++; addLog(`🔖 ${t('Watchlist', 'Ver depois', 'Watchlist')}: ${movie.title ?? row.Name}`) }
    }

    // ── reviews ───────────────────────────────────────────────────────────────
    for (const row of parsed.reviews) {
      if (!row.Review?.trim()) continue
      done++; setProgress(done)
      if (tieneLink(row.Review)) { addLog(`⛔ ${t('Reseña con un link, no se importa', 'Resenha com link, não será importada', 'Review contains a link, not imported')}: ${row.Name}`); continue }
      const movie = await getTmdb(row.Name, row.Year)
      if (!movie) { notFound.push(`${row.Name} (${row.Year})`); continue }
      const rating = row.Rating ? Math.max(0.5, Math.min(5, parseFloat(row.Rating))) : null
      const { error } = await supabase.from('reviews').upsert({
        user_id: user.id, media_id: movie.id, media_type: 'movie',
        title: movie.title ?? row.Name, poster_path: movie.poster_path ?? null,
        body: row.Review.trim(), rating: isNaN(rating ?? NaN) ? null : rating,
        recommended: true, has_spoiler: false,
        created_at: new Date().toISOString(),
        origen: ORIGEN,
      }, { onConflict: 'user_id,media_id,media_type' })
      if (!error) { res.reviewsImported++; addLog(`✍ ${t('Reseña importada', 'Resenha importada', 'Review imported')}: ${movie.title ?? row.Name}`) }
    }

    res.notFound = [...new Set(notFound)]

    // Lo importado no suma puntos (decidido el 2026-09-24): importar no es
    // mirar, y 500 películas de Letterboxd llevaban directo al nivel máximo.

    setResult(res)
    setPhase('done')
    addLog(t('🎉 Importación completada.', '🎉 Importação concluída.', '🎉 Import complete.'))
    const importedTotal = res.watchedImported + res.ratingsImported + res.watchlistImported + res.reviewsImported
    toast.success(`${t('Importación completada', 'Importação concluída', 'Import complete')}: ${importedTotal} ${importedTotal !== 1 ? t('títulos importados', 'títulos importados', 'titles imported') : t('título importado', 'título importado', 'title imported')}`)
  }

  return (
    <div className="min-h-screen bg-[#0A0A0F]">
      <div className="max-w-2xl mx-auto px-4 py-10">

        {/* Header */}
        <div className="mb-8">
          <Link href="/profile" className="text-xs text-[#A0A0B0] hover:text-white mb-4 inline-flex items-center gap-1 transition-colors">
            {t('← Volver al perfil', '← Voltar ao perfil', '← Back to profile')}
          </Link>
          <h1 className="text-3xl font-bold text-white mt-2 mb-2 flex items-center gap-3">
            <span className="text-4xl">📥</span> {t('Importar desde Letterboxd', 'Importar do Letterboxd', 'Import from Letterboxd')}
          </h1>
          <p className="text-[#A0A0B0]">{t('Traé tu historial completo de Letterboxd a Glynbox en pocos minutos.', 'Traga todo o seu histórico do Letterboxd para o Glynbox em poucos minutos.', 'Bring your full Letterboxd history to Glynbox in just a few minutes.')}</p>
        </div>

        {/* Instructions */}
        <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-6 mb-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#FFFD02] mb-4">{t('Cómo exportar tus datos de Letterboxd', 'Como exportar seus dados do Letterboxd', 'How to export your Letterboxd data')}</h2>
          <ol className="space-y-3">
            {[
              { n: 1, text: t('Entrá a', 'Acesse', 'Go to'), link: 'letterboxd.com → Settings → Data', note: t('O directo: letterboxd.com/[tuusuario]/settings/data', 'Ou direto: letterboxd.com/[seuusuario]/settings/data', 'Or go straight to: letterboxd.com/[yourusername]/settings/data') },
              { n: 2, text: t('Hacé clic en "Export Your Data"', 'Clique em "Export Your Data"', 'Click "Export Your Data"'), note: t('Letterboxd te manda un email con un link de descarga', 'O Letterboxd envia um e-mail com um link para baixar', 'Letterboxd will email you a download link') },
              { n: 3, text: t('Descargá el ZIP', 'Baixe o ZIP', 'Download the ZIP'), note: t('No hace falta descomprimirlo', 'Não precisa descompactar', 'No need to unzip it') },
              { n: 4, text: t('Subilo acá abajo', 'Envie aqui embaixo', 'Upload it below'), note: t('O, si ya lo descomprimiste, subí los .csv sueltos', 'Ou, se já descompactou, envie os .csv avulsos', 'Or, if you already unzipped it, upload the individual .csv files') },
            ].map(step => (
              <li key={step.n} className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-black shrink-0 mt-0.5" style={{ backgroundColor: '#FFFD02' }}>{step.n}</span>
                <div>
                  <p className="text-sm text-white">{step.text}</p>
                  <p className="text-xs text-[#A0A0B0] mt-0.5">{step.note}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        {/* Upload zones */}
        {phase === 'idle' && (
          <>
            <label className="relative flex flex-col items-center justify-center gap-2 p-6 mb-3 rounded-xl border-2 border-dashed border-[#FFFD02]/50 bg-[#FFFD02]/5 cursor-pointer hover:border-[#FFFD02] transition-colors">
              <input
                type="file"
                accept=".zip,application/zip"
                className="absolute inset-0 opacity-0 cursor-pointer"
                onChange={e => { if (e.target.files?.[0]) void handleZip(e.target.files[0]) }}
              />
              <Upload size={22} className="text-[#FFFD02]" />
              <p className="text-sm font-semibold text-white">{t('Subí el ZIP de Letterboxd', 'Envie o ZIP do Letterboxd', 'Upload your Letterboxd ZIP')}</p>
              <p className="text-xs text-[#A0A0B0]">{t('Tal cual te llega, sin descomprimir', 'Do jeito que chega, sem descompactar', 'Just as you received it, no need to unzip')}</p>
            </label>
            {zipError && <p className="text-xs text-red-400 mb-3">{zipError}</p>}
            <p className="text-xs text-[#A0A0B0] text-center mb-3">{t('o los archivos sueltos', 'ou os arquivos avulsos', 'or the individual files')}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
              {FILE_TYPES.map(({ key, label, icon, desc }) => {
                const file = files[key]
                return (
                  <label
                    key={key}
                    onDragOver={e => { e.preventDefault(); setDragOver(key) }}
                    onDragLeave={() => setDragOver(null)}
                    onDrop={e => handleDrop(key, e)}
                    className={`relative flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed cursor-pointer transition-all ${
                      dragOver === key
                        ? 'border-[#FFFD02] bg-[#FFFD02]/5'
                        : file
                        ? 'border-[#22c55e]/60 bg-[#22c55e]/5'
                        : 'border-[#2A2A3A] hover:border-zinc-600 bg-[#13131A]'
                    }`}
                  >
                    <input
                      type="file"
                      accept=".csv"
                      className="absolute inset-0 opacity-0 cursor-pointer"
                      onChange={e => { if (e.target.files?.[0]) handleFile(key, e.target.files[0]) }}
                    />
                    <div className={file ? 'text-[#22c55e]' : 'text-[#A0A0B0]'}>
                      {file ? <CheckCircle size={22} /> : icon}
                    </div>
                    <p className="text-sm font-semibold text-white">{label}</p>
                    <p className="text-xs text-[#A0A0B0]">{file ? `✓ ${file.name}` : desc}</p>
                  </label>
                )
              })}
            </div>

            <button
              onClick={runImport}
              disabled={!hasAnyFile}
              className="w-full py-4 rounded-full text-black font-bold text-base transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              style={{ backgroundColor: '#FFFD02' }}
            >
              <Upload size={18} />
              {t('Importar datos', 'Importar dados', 'Import data')}
            </button>
            <p className="text-xs text-[#A0A0B0] text-center mt-3">{t('Los datos se agregan sin sobreescribir los que ya tenés en Glynbox.', 'Os dados são adicionados sem substituir os que você já tem no Glynbox.', 'Your data is added without overwriting what you already have on Glynbox.')}</p>
          </>
        )}

        {/* Progress */}
        {phase === 'processing' && (
          <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-6">
            <div className="flex items-center gap-3 mb-4">
              <Loader2 size={20} className="animate-spin text-[#FFFD02] shrink-0" />
              <p className="text-white font-semibold">
                {t('Procesando', 'Processando', 'Processing')} {progress} {t('de', 'de', 'of')} {total} {t('títulos', 'títulos', 'titles')}…
              </p>
            </div>
            {total > 0 && (
              <div className="h-2 bg-[#1C1C27] rounded-full overflow-hidden mb-5">
                <div
                  className="h-full bg-[#FFFD02] rounded-full transition-all duration-300"
                  style={{ width: `${(progress / total) * 100}%` }}
                />
              </div>
            )}
            <div
              ref={logRef}
              className="bg-[#0A0A0F] rounded-xl p-4 h-48 overflow-y-auto font-mono text-xs space-y-1"
            >
              {log.map((l, i) => (
                <p key={i} className="text-zinc-400 leading-relaxed">{l}</p>
              ))}
            </div>
          </div>
        )}

        {/* Done */}
        {phase === 'done' && result && (
          <div className="space-y-4">
            {/* Summary cards */}
            <div className="bg-[#13131A] border border-[#22c55e]/30 rounded-2xl p-6">
              <div className="flex items-center gap-3 mb-5">
                <CheckCircle size={22} className="text-[#22c55e]" />
                <h2 className="text-lg font-bold text-white">{t('Importación completada', 'Importação concluída', 'Import complete')}</h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { icon: <Film size={16} />, label: t('Películas vistas', 'Filmes vistos', 'Watched movies'), value: result.watchedImported, color: '#FFFD02' },
                  { icon: <Star size={16} />, label: t('Calificaciones', 'Notas', 'Ratings'), value: result.ratingsImported, color: '#F5A623' },
                  { icon: <Bookmark size={16} />, label: t('Watchlist', 'Ver depois', 'Watchlist'), value: result.watchlistImported, color: '#60a5fa' },
                  { icon: <FileText size={16} />, label: t('Reseñas', 'Resenhas', 'Reviews'), value: result.reviewsImported, color: '#a78bfa' },
                ].map(s => (
                  <div key={s.label} className="bg-[#0A0A0F] rounded-xl p-4 text-center">
                    <div className="flex justify-center mb-2" style={{ color: s.color }}>{s.icon}</div>
                    <p className="text-2xl font-bold text-white">{s.value}</p>
                    <p className="text-xs text-[#A0A0B0] mt-0.5">{s.label}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Not found */}
            {result.notFound.length > 0 && (
              <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-3">
                  <AlertCircle size={16} className="text-amber-400 shrink-0" />
                  <p className="text-sm font-semibold text-white">{result.notFound.length} {result.notFound.length === 1 ? t('título', 'título', 'title') : t('títulos', 'títulos', 'titles')} {t('no encontrado', 'não encontrado', 'not found')}{result.notFound.length !== 1 ? 's' : ''} {t('en', 'no', 'on')} TMDB</p>
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {result.notFound.map((titulo, i) => (
                    <p key={i} className="text-xs text-[#A0A0B0]">• {titulo}</p>
                  ))}
                </div>
              </div>
            )}

            {/* Log */}
            <div
              ref={logRef}
              className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-4 h-40 overflow-y-auto font-mono text-xs space-y-1"
            >
              {log.map((l, i) => <p key={i} className="text-zinc-500 leading-relaxed">{l}</p>)}
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <Link href="/profile" className="flex-1 py-3 rounded-full text-black font-bold text-sm text-center transition-colors flex items-center justify-center gap-2" style={{ backgroundColor: '#FFFD02' }}>
                {t('Ver mi perfil', 'Ver meu perfil', 'View my profile')} <ChevronRight size={16} />
              </Link>
              <button
                onClick={() => { setPhase('idle'); setFiles({ watched: null, ratings: null, watchlist: null, reviews: null }); setLog([]); setResult(null) }}
                className="px-5 py-3 rounded-full text-[#A0A0B0] hover:text-white border border-[#2A2A3A] hover:border-zinc-500 text-sm transition-colors"
              >
                {t('Importar más', 'Importar mais', 'Import more')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
