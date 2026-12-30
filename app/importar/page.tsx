'use client'

import { useState, useRef } from 'react'
import { useRouter } from '@/components/useRouter'
import Link from '@/components/Enlace'
import JSZip from 'jszip'
import { createClient } from '@/lib/supabase'
import { Upload, CheckCircle, AlertCircle, Loader2, Film, Star, Bookmark, FileText, Heart, ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { useIdioma, useTr } from '@/components/useIdioma'
import { idiomaTmdb } from '@/lib/idioma'
import {
  ARCHIVOS_LETTERBOXD, abrirZipSofa, decodificar, destinoSofa, importar, leerImdb, leerLetterboxd, leerSofaTime,
  tipoCsvImdb, type ArchivoLetterboxd, type Fuente, type Lectura, type ResultadoImportacion,
} from '@/lib/importar'

const TMDB_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY ?? ''

const NOMBRES: Record<Fuente, string> = { letterboxd: 'Letterboxd', sofatime: 'Sofa Time', imdb: 'IMDb' }

/** Un archivo ya leído. `clave`: el de Letterboxd o IMDb que es; en Sofa Time, su nombre. */
interface Archivo { clave: string; nombre: string; texto: string }

// ── Main component ────────────────────────────────────────────────────────────

export default function ImportarPage() {
  const router = useRouter()
  const idioma = useIdioma()
  const t = useTr()
  const supabase = useRef(createClient()).current

  const [fuente, setFuente] = useState<Fuente>('letterboxd')
  const [archivos, setArchivos] = useState<Archivo[]>([])
  const [dragOver, setDragOver] = useState<string | null>(null)
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null)
  const [phase, setPhase] = useState<'idle' | 'processing' | 'done'>('idle')
  const [progress, setProgress] = useState(0)
  const [total, setTotal] = useState(0)
  const [log, setLog] = useState<string[]>([])
  const [result, setResult] = useState<ResultadoImportacion | null>(null)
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

  function elegirFuente(f: Fuente) {
    setFuente(f)
    setArchivos([])
    setErrorArchivo(null)
  }

  /** Suma los archivos a los que ya había; uno del mismo tipo reemplaza al anterior. */
  function agregar(nuevos: Archivo[]) {
    setArchivos(prev => [...prev.filter(a => !nuevos.some(n => n.clave === a.clave)), ...nuevos])
  }

  async function cargarCsvLetterboxd(clave: string, file: File) {
    setErrorArchivo(null)
    if (!file.name.toLowerCase().endsWith('.csv')) return
    agregar([{ clave, nombre: file.name, texto: await file.text() }])
  }

  /**
   * El ZIP tal cual lo manda Letterboxd, sin descomprimir: en el celular (y
   * desde la app, que abre esta página) descomprimir y subir cuatro archivos
   * de a uno era donde la gente abandonaba. Se toman los cuatro CSV de la
   * raíz del ZIP; `likes/`, `lists/` y los demás no se usan.
   */
  async function cargarZipLetterboxd(file: File) {
    setErrorArchivo(null)
    try {
      const zip = await JSZip.loadAsync(file)
      const encontrados: Archivo[] = []
      for (const clave of ARCHIVOS_LETTERBOXD) {
        const entrada = zip.file(`${clave}.csv`)
        if (entrada) encontrados.push({ clave, nombre: `${clave}.csv`, texto: await entrada.async('string') })
      }
      if (!encontrados.length) {
        setErrorArchivo(t('Ese ZIP no tiene los archivos de Letterboxd (watched.csv, ratings.csv…).', 'Esse ZIP não tem os arquivos do Letterboxd (watched.csv, ratings.csv…).', "That ZIP doesn't contain the Letterboxd files (watched.csv, ratings.csv…)."))
        return
      }
      setArchivos(encontrados)
    } catch {
      setErrorArchivo(t('No pudimos abrir el ZIP. Probá de nuevo o subí los CSV sueltos.', 'Não conseguimos abrir o ZIP. Tente de novo ou envie os CSV avulsos.', "We couldn't open the ZIP. Try again or upload the CSV files separately."))
    }
  }

  /** El ZIP, o los archivos sueltos: Safari en Mac descomprime solo lo que baja. */
  async function cargarSofaTime(files: File[]) {
    setErrorArchivo(null)
    try {
      const encontrados: Archivo[] = []
      for (const file of files) {
        const leidos = file.name.toLowerCase().endsWith('.zip')
          ? await abrirZipSofa(await JSZip.loadAsync(file))
          : destinoSofa(file.name) ? [{ nombre: file.name, texto: await file.text() }] : []
        encontrados.push(...leidos.map(a => ({ clave: a.nombre, ...a })))
      }
      if (!encontrados.length) {
        setErrorArchivo(t('Ahí no están los archivos de Sofa Time (watchedMovie, watchedShow…).', 'Aí não estão os arquivos do Sofa Time (watchedMovie, watchedShow…).', "Those aren't the Sofa Time files (watchedMovie, watchedShow…)."))
        return
      }
      leerSofaTime(encontrados) // tira si alguno está roto, antes de empezar
      agregar(encontrados)
    } catch {
      setErrorArchivo(t('No pudimos leer el archivo. Volvé a exportarlo desde Sofa Time y probá de nuevo.', 'Não conseguimos ler o arquivo. Exporte de novo pelo Sofa Time e tente outra vez.', "We couldn't read the file. Export it again from Sofa Time and retry."))
    }
  }

  async function cargarImdb(files: File[]) {
    setErrorArchivo(null)
    for (const file of files) {
      const texto = decodificar(await file.arrayBuffer())
      const clave = tipoCsvImdb(texto)
      if (clave) agregar([{ clave, nombre: file.name, texto }])
      else setErrorArchivo(`${file.name}: ${t('no es un CSV de calificaciones ni de Watchlist de IMDb.', 'não é um CSV de notas nem da Watchlist do IMDb.', "isn't an IMDb ratings or Watchlist CSV.")}`)
    }
  }

  function leer(): Lectura {
    if (fuente === 'sofatime') return leerSofaTime(archivos)
    if (fuente === 'imdb') return leerImdb(archivos.map(a => a.texto))
    return leerLetterboxd(Object.fromEntries(archivos.map(a => [a.clave, a.texto])) as Partial<Record<ArchivoLetterboxd, string>>)
  }

  async function runImport() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { router.push('/auth'); return }

    const lectura = leer()
    if (lectura.items.length === 0) {
      setErrorArchivo(t('No hay nada para importar en esos archivos.', 'Não há nada para importar nesses arquivos.', 'There is nothing to import in those files.'))
      return
    }

    setPhase('processing')
    setLog([])
    setResult(null)
    setProgress(0)
    setTotal(0)

    // Lo importado no suma puntos (decidido el 2026-09-24): importar no es
    // mirar, y 500 películas de Letterboxd llevaban directo al nivel máximo.
    const res = await importar(supabase, user.id, fuente, lectura, { clave: TMDB_KEY, idioma: idiomaTmdb(idioma) }, {
      alAvanzar: (hechos, deTotal) => { setProgress(hechos); setTotal(deTotal) },
      alAnotar: (it, estado) => addLog(estado === 'ok' ? `✓ ${it.titulo}` : `⚠ ${t('No encontrada', 'Não encontrado', 'Not found')}: ${it.titulo}`),
    })

    setResult(res)
    setPhase('done')
    toast.success(t('Importación completada', 'Importação concluída', 'Import complete'))
  }

  const pasos: { texto: string; nota?: string }[] = fuente === 'letterboxd' ? [
    { texto: t('Entrá a letterboxd.com → Settings → Data', 'Acesse letterboxd.com → Settings → Data', 'Go to letterboxd.com → Settings → Data'), nota: t('O directo: letterboxd.com/[tuusuario]/settings/data', 'Ou direto: letterboxd.com/[seuusuario]/settings/data', 'Or go straight to: letterboxd.com/[yourusername]/settings/data') },
    { texto: t('Hacé clic en "Export Your Data"', 'Clique em "Export Your Data"', 'Click "Export Your Data"'), nota: t('Letterboxd te manda un email con un link de descarga', 'O Letterboxd envia um e-mail com um link para baixar', 'Letterboxd will email you a download link') },
    { texto: t('Descargá el ZIP', 'Baixe o ZIP', 'Download the ZIP'), nota: t('No hace falta descomprimirlo', 'Não precisa descompactar', 'No need to unzip it') },
    { texto: t('Subilo acá abajo', 'Envie aqui embaixo', 'Upload it below'), nota: t('O, si ya lo descomprimiste, subí los .csv sueltos', 'Ou, se já descompactou, envie os .csv avulsos', 'Or, if you already unzipped it, upload the individual .csv files') },
  ] : fuente === 'sofatime' ? [
    { texto: t('Exportá tus datos desde la app Sofa Time', 'Exporte seus dados pelo app Sofa Time', 'Export your data from the Sofa Time app'), nota: t('Te da un ZIP que se llama sofa_time_export_…', 'Ele gera um ZIP chamado sofa_time_export_…', 'You get a ZIP named sofa_time_export_…') },
    { texto: t('Guardá el ZIP en tu celular o tu compu', 'Salve o ZIP no celular ou no computador', 'Save the ZIP to your phone or computer'), nota: t('No hace falta descomprimirlo', 'Não precisa descompactar', 'No need to unzip it') },
    { texto: t('Subilo acá abajo', 'Envie aqui embaixo', 'Upload it below'), nota: t('Entran tus vistas, notas y favoritos. Tus listas van a Ver después', 'Entram seus vistos, notas e favoritos. Suas listas vão para Ver depois', 'We bring in your watched titles, ratings and favorites. Your lists go to your Watchlist') },
  ] : [
    { texto: t('Entrá a imdb.com desde un navegador, con tu cuenta', 'Acesse imdb.com pelo navegador, com sua conta', 'Open imdb.com in a browser and sign in') },
    { texto: t('Abrí "Your Ratings" y tocá "Export"', 'Abra "Your Ratings" e toque em "Export"', 'Open "Your Ratings" and select "Export"'), nota: t('Hacé lo mismo en tu Watchlist, si la usás', 'Faça o mesmo na sua Watchlist, se você usa', 'Do the same on your Watchlist, if you use it') },
    { texto: t('Descargá los CSV', 'Baixe os CSV', 'Download the CSV files'), nota: t('Si no bajan solos, están en imdb.com/exports', 'Se não baixarem sozinhos, estão em imdb.com/exports', "If they don't download on their own, find them at imdb.com/exports") },
    { texto: t('Subilos acá abajo', 'Envie aqui embaixo', 'Upload them below'), nota: t('Uno solo o los dos juntos', 'Só um ou os dois juntos', 'Just one, or both together') },
  ]

  const zona = fuente === 'letterboxd' ? {
    titulo: t('Subí el ZIP de Letterboxd', 'Envie o ZIP do Letterboxd', 'Upload your Letterboxd ZIP'),
    nota: t('Tal cual te llega, sin descomprimir', 'Do jeito que chega, sem descompactar', 'Just as you received it, no need to unzip'),
    accept: '.zip,application/zip', cargar: (f: File[]) => cargarZipLetterboxd(f[0]),
  } : fuente === 'sofatime' ? {
    titulo: t('Subí el ZIP de Sofa Time', 'Envie o ZIP do Sofa Time', 'Upload your Sofa Time ZIP'),
    nota: t('Tal cual sale de la app, sin descomprimir', 'Do jeito que sai do app, sem descompactar', 'Just as the app exports it, no need to unzip'),
    accept: '.zip,application/zip,.json,application/json,.stlist', cargar: cargarSofaTime,
  } : {
    titulo: t('Subí los CSV de IMDb', 'Envie os CSV do IMDb', 'Upload your IMDb CSV files'),
    nota: t('Calificaciones, Watchlist o los dos', 'Notas, Watchlist ou os dois', 'Ratings, Watchlist, or both'),
    accept: '.csv,text/csv', cargar: cargarImdb,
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
            <span className="text-4xl">📥</span> {t('Importar tu historial', 'Importar seu histórico', 'Import your history')}
          </h1>
          <p className="text-[#A0A0B0]">{t('Traé lo que ya tenés en otra app a Glynbox en pocos minutos.', 'Traga o que você já tem em outro app para o Glynbox em poucos minutos.', 'Bring what you already have in another app to Glynbox in just a few minutes.')}</p>
        </div>

        {/* De dónde */}
        <div role="group" aria-label={t('¿Desde dónde importás?', 'De onde você importa?', 'Where are you importing from?')} className="grid grid-cols-3 gap-2 mb-6">
          {(Object.keys(NOMBRES) as Fuente[]).map(f => (
            <button
              key={f}
              type="button"
              aria-pressed={fuente === f}
              disabled={phase !== 'idle'}
              onClick={() => elegirFuente(f)}
              className={`py-3 rounded-xl border text-sm font-semibold transition-colors disabled:cursor-not-allowed ${
                fuente === f
                  ? 'border-[#FFFD02] bg-[#FFFD02]/10 text-[#FFFD02]'
                  : 'border-[#2A2A3A] bg-[#13131A] text-[#A0A0B0] hover:text-white hover:border-zinc-600 disabled:opacity-40'
              }`}
            >
              {NOMBRES[f]}
            </button>
          ))}
        </div>

        {/* Instructions */}
        <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-6 mb-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#FFFD02] mb-4">{`${t('Cómo exportar tus datos de', 'Como exportar seus dados do', 'How to export your data from')} ${NOMBRES[fuente]}`}</h2>
          <ol className="space-y-3">
            {pasos.map((paso, i) => (
              <li key={paso.texto} className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-black shrink-0 mt-0.5" style={{ backgroundColor: '#FFFD02' }}>{i + 1}</span>
                <div>
                  <p className="text-sm text-white">{paso.texto}</p>
                  {paso.nota && <p className="text-xs text-[#A0A0B0] mt-0.5">{paso.nota}</p>}
                </div>
              </li>
            ))}
          </ol>
        </div>

        {/* Upload zones */}
        {phase === 'idle' && (
          <>
            <label
              onDragOver={e => { e.preventDefault(); setDragOver('zona') }}
              onDragLeave={() => setDragOver(null)}
              onDrop={e => { e.preventDefault(); setDragOver(null); if (e.dataTransfer.files.length) void zona.cargar([...e.dataTransfer.files]) }}
              className={`relative flex flex-col items-center justify-center gap-2 p-6 mb-3 rounded-xl border-2 border-dashed bg-[#FFFD02]/5 cursor-pointer hover:border-[#FFFD02] transition-colors ${dragOver === 'zona' ? 'border-[#FFFD02]' : 'border-[#FFFD02]/50'}`}
            >
              <input
                key={fuente}
                type="file"
                accept={zona.accept}
                multiple={fuente !== 'letterboxd'}
                className="absolute inset-0 opacity-0 cursor-pointer"
                onChange={e => {
                  const elegidos = [...(e.target.files ?? [])]
                  e.target.value = '' // para poder elegir de nuevo el mismo archivo
                  if (elegidos.length) void zona.cargar(elegidos)
                }}
              />
              <Upload size={22} className="text-[#FFFD02]" />
              <p className="text-sm font-semibold text-white">{zona.titulo}</p>
              <p className="text-xs text-[#A0A0B0]">{zona.nota}</p>
            </label>
            {errorArchivo && <p role="alert" className="text-xs text-red-400 mb-3">{errorArchivo}</p>}
            {fuente !== 'letterboxd' && archivos.length > 0 && (
              <ul className="mb-6 space-y-1.5">
                {archivos.map(a => (
                  <li key={a.clave} className="flex items-center gap-2 text-xs text-[#A0A0B0] min-w-0">
                    <CheckCircle size={14} className="text-[#22c55e] shrink-0" />
                    <span className="truncate">{a.nombre}</span>
                    {fuente === 'imdb' && <span className="text-white shrink-0">{a.clave === 'ratings' ? t('Calificaciones', 'Notas', 'Ratings') : 'Watchlist'}</span>}
                  </li>
                ))}
              </ul>
            )}
            {fuente === 'letterboxd' && (<>
            <p className="text-xs text-[#A0A0B0] text-center mb-3">{t('o los archivos sueltos', 'ou os arquivos avulsos', 'or the individual files')}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
              {FILE_TYPES.map(({ key, label, icon, desc }) => {
                const archivo = archivos.find(a => a.clave === key)
                return (
                  <label
                    key={key}
                    onDragOver={e => { e.preventDefault(); setDragOver(key) }}
                    onDragLeave={() => setDragOver(null)}
                    onDrop={e => { e.preventDefault(); setDragOver(null); if (e.dataTransfer.files[0]) void cargarCsvLetterboxd(key, e.dataTransfer.files[0]) }}
                    className={`relative flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed cursor-pointer transition-all ${
                      dragOver === key
                        ? 'border-[#FFFD02] bg-[#FFFD02]/5'
                        : archivo
                        ? 'border-[#22c55e]/60 bg-[#22c55e]/5'
                        : 'border-[#2A2A3A] hover:border-zinc-600 bg-[#13131A]'
                    }`}
                  >
                    <input
                      type="file"
                      accept=".csv"
                      className="absolute inset-0 opacity-0 cursor-pointer"
                      onChange={e => { if (e.target.files?.[0]) void cargarCsvLetterboxd(key, e.target.files[0]) }}
                    />
                    <div className={archivo ? 'text-[#22c55e]' : 'text-[#A0A0B0]'}>
                      {archivo ? <CheckCircle size={22} /> : icon}
                    </div>
                    <p className="text-sm font-semibold text-white">{label}</p>
                    <p className="text-xs text-[#A0A0B0]">{archivo ? `✓ ${archivo.nombre}` : desc}</p>
                  </label>
                )
              })}
            </div>
            </>)}

            <button
              onClick={runImport}
              disabled={archivos.length === 0}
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
                  { icon: <Film size={16} />, label: t('Vistas', 'Vistos', 'Watched'), value: result.nuevos.watched, color: '#FFFD02' },
                  { icon: <Star size={16} />, label: t('Notas', 'Notas', 'Ratings'), value: result.nuevos.ratings, color: '#F5A623' },
                  { icon: <Bookmark size={16} />, label: t('Ver después', 'Ver depois', 'Watchlist'), value: result.nuevos.watchlist, color: '#60a5fa' },
                  fuente === 'letterboxd'
                    ? { icon: <FileText size={16} />, label: t('Reseñas', 'Resenhas', 'Reviews'), value: result.nuevos.reviews, color: '#a78bfa' }
                    : { icon: <Heart size={16} />, label: t('Favoritos', 'Favoritos', 'Favorites'), value: result.nuevos.favorites, color: '#f472b6' },
                ].map(s => (
                  <div key={s.label} className="bg-[#0A0A0F] rounded-xl p-4 text-center">
                    <div className="flex justify-center mb-2" style={{ color: s.color }}>{s.icon}</div>
                    <p className="text-2xl font-bold text-white">{s.value}</p>
                    <p className="text-xs text-[#A0A0B0] mt-0.5">{s.label}</p>
                  </div>
                ))}
              </div>
              {result.yaEstaban > 0 && (
                <p className="text-xs text-[#A0A0B0] mt-4">{t('Ya estaban en Glynbox y quedaron como las tenías', 'Já estavam no Glynbox e ficaram como você tinha', 'Already on Glynbox and left as they were')}: {result.yaEstaban}</p>
              )}
              {result.ignorados > 0 && (
                <p className="text-xs text-[#A0A0B0] mt-2">
                  {fuente === 'letterboxd'
                    ? t('Reseñas con un link, que no se importan', 'Resenhas com link, que não são importadas', 'Reviews containing a link, not imported')
                    : fuente === 'sofatime'
                    ? t('Las que dejaste de ver, que no se importan como vistas', 'As que você parou de ver, que não entram como vistas', 'Titles you stopped watching, not imported as watched')
                    : t('Episodios, videojuegos y otros que no son películas ni series', 'Episódios, videogames e outros que não são filmes nem séries', "Episodes, video games and others that aren't movies or shows")}: {result.ignorados}
                </p>
              )}
            </div>

            {/* Not found */}
            {[
              { titulo: t('No pudimos reconocer', 'Não conseguimos reconhecer', "We couldn't recognize"), lista: result.noReconocidos },
              { titulo: t('Hubo un error al traer estos. Volvé a importar para completarlos', 'Houve um erro ao trazer estes. Importe de novo para completar', 'Something went wrong with these. Import again to complete them'), lista: result.fallidos },
            ].filter(b => b.lista.length > 0).map(b => (
              <div key={b.titulo} className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-3">
                  <AlertCircle size={16} className="text-amber-400 shrink-0" />
                  <p className="text-sm font-semibold text-white">{b.titulo}: {b.lista.length}</p>
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {b.lista.map(titulo => (
                    <p key={titulo} className="text-xs text-[#A0A0B0]">• {titulo}</p>
                  ))}
                </div>
              </div>
            ))}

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
                onClick={() => { setPhase('idle'); setArchivos([]); setLog([]); setResult(null) }}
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
