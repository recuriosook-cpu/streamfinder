'use client'

import { useEffect, useState } from 'react'
import { useRouter } from '@/components/useRouter'
import { ArrowLeft, Clapperboard, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase'
import { track } from '@/lib/analytics'
import { useIdioma, useTr } from '@/components/useIdioma'
import { paramTitulos, tr, type Idioma } from '@/lib/idioma'
import { enPlataformaPt } from '@/lib/plataforma-pt'
import { buildProviderUrl } from '@/lib/providers'
import { useCountry } from '@/context/CountryContext'
import { mediaImagePath } from '@/lib/share-urls'
import CompartirHistoria from '@/components/CompartirHistoria'
import type { AvisoQueVeoHoy, Compania, Ganas, ResultadoQueVeoHoy } from '@/lib/que-veo-hoy'
import { DURACIONES_POR_TIPO, type Duracion, type Tipo } from '@/lib/que-veo-hoy-opciones'

/**
 * "¿Qué veo hoy?": cuatro preguntas (película o serie, con quién, qué ganas y
 * cuánto tiempo, que en series es lo que dura el episodio) y UNA recomendación a pantalla completa, con "La veo", "Otra" (hasta 3) y "Guardar para
 * después". La próxima vez ofrece "¿Lo mismo que la última vez?". Reemplaza al
 * recomendador por ánimo. Es lo mismo que `QueVeoHoy` de la app; las dos usan
 * `/api/que-veo-hoy` (`lib/que-veo-hoy.ts`).
 */

/** En castellano, en portugués y en inglés. */
type Texto = [es: string, pt: string, en: string]

const TIPOS: { id: Tipo; texto: Texto }[] = [
  { id: 'pelicula', texto: ['Película', 'Filme', "Movie"] },
  { id: 'serie', texto: ['Serie', 'Série', "Show"] },
  { id: 'igual', texto: ['Me da igual', 'Tanto faz', "I don't mind"] },
]
const COMPANIAS: { id: Compania; texto: Texto }[] = [
  { id: 'solo', texto: ['Solo', 'Só eu', "Just me"] },
  { id: 'pareja', texto: ['En pareja', 'A dois', "With my partner"] },
  { id: 'amigos', texto: ['Con amigos', 'Com amigos', "With friends"] },
  { id: 'familia', texto: ['En familia', 'Em família', "With family"] },
]
const GANAS: { id: Ganas; texto: Texto }[] = [
  { id: 'reirme', texto: ['Reírme', 'Rir', "Laugh"] },
  { id: 'emocionarme', texto: ['Emocionarme', 'Me emocionar', "Get emotional"] },
  { id: 'asustarme', texto: ['Asustarme', 'Levar sustos', "Get scared"] },
  { id: 'accion', texto: ['Acción', 'Ação', "Action"] },
  { id: 'intriga', texto: ['Intriga', 'Mistério', "Mystery"] },
]
/** La pregunta del tiempo y sus opciones cambian con el tipo: en series se habla del episodio. */
const TIEMPO: Record<Tipo, { pregunta: Texto; opciones: Partial<Record<Duracion, Texto>> }> = {
  pelicula: {
    pregunta: ['¿Cuánto tiempo tenés?', 'Quanto tempo você tem?', "How much time do you have?"],
    opciones: { corta: ['Menos de 1:30 h', 'Menos de 1h30', "Under 1.5 hours"], hasta2: ['Hasta 2 h', 'Até 2 h', "Up to 2 hours"], larga: ['Más de 2 h', 'Mais de 2 h', "Over 2 hours"], sinApuro: ['Sin apuro', 'Sem pressa', "No rush"] },
  },
  serie: {
    pregunta: ['¿Cuánto tiempo tenés por episodio?', 'Quanto tempo você tem por episódio?', "How much time do you have per episode?"],
    opciones: { corta: ['Poco: episodios de 20-30 min', 'Pouco: episódios de 20-30 min', "A little: 20–30 min episodes"], hasta2: ['Un rato: episodios de hasta 1 h', 'Um tempinho: episódios de até 1 h', "A while: episodes up to 1 hour"], sinApuro: ['Sin apuro', 'Sem pressa', "No rush"] },
  },
  igual: {
    pregunta: ['¿Cuánto tiempo tenés?', 'Quanto tempo você tem?', "How much time do you have?"],
    opciones: {
      corta: ['Poco: menos de 1:30 h o episodios cortos', 'Pouco: menos de 1h30 ou episódios curtos', "A little: under 1.5 hours or short episodes"],
      hasta2: ['Un rato: hasta 2 h o episodios de hasta 1 h', 'Um tempinho: até 2 h ou episódios de até 1 h', "A while: up to 2 hours or episodes up to 1 hour"],
      larga: ['Mucho: una película de más de 2 h', 'Bastante: um filme de mais de 2 h', "Plenty: a movie over 2 hours"],
      sinApuro: ['Sin apuro', 'Sem pressa', "No rush"],
    },
  },
}
const OTRAS_MAXIMO = 3

const ULTIMA_KEY = 'glynbox_que_veo_hoy_ultima'
const MOSTRADAS_KEY = 'glynbox_que_veo_hoy_mostradas'
const SEMANA_MS = 7 * 24 * 60 * 60 * 1000

type Respuestas = { tipo: Tipo; compania: Compania; ganas: Ganas; duracion: Duracion }
type Paso = 'inicio' | 'preguntas' | 'buscando' | 'nada' | 'error'

function leer<T>(clave: string): T | null {
  try { const raw = localStorage.getItem(clave); return raw ? (JSON.parse(raw) as T) : null } catch { return null }
}
function escribir(clave: string, valor: unknown): void {
  try { localStorage.setItem(clave, JSON.stringify(valor)) } catch { /* sin storage */ }
}

/** Lo mostrado en la última semana: no vuelve. */
function mostradas(): Record<string, number> {
  const ahora = Date.now()
  return Object.fromEntries(Object.entries(leer<Record<string, number>>(MOSTRADAS_KEY) ?? {}).filter(([, en]) => ahora - en < SEMANA_MS))
}
function anotarMostrada(r: ResultadoQueVeoHoy): void {
  escribir(MOSTRADAS_KEY, { ...mostradas(), [`${r.mediaType}:${r.id}`]: Date.now() })
}

/** Las últimas respuestas, si siguen siendo opciones de hoy (las de antes de la pregunta de película o serie no). */
function ultimasValidas(): Respuestas | null {
  const r = leer<Respuestas>(ULTIMA_KEY)
  return r && TIPOS.some(t => t.id === r.tipo) && COMPANIAS.some(c => c.id === r.compania) && GANAS.some(g => g.id === r.ganas) &&
    DURACIONES_POR_TIPO[r.tipo].includes(r.duracion) ? r : null
}

/** "1 h 52 min", o "Episodios de 45 min" en series. */
function duracionTexto(r: ResultadoQueVeoHoy, idioma: Idioma): string | null {
  if (!r.duracion) return null
  const h = Math.floor(r.duracion / 60)
  const m = r.duracion % 60
  const texto = h > 0 ? `${h} h${m > 0 ? ` ${m} min` : ''}` : `${m} min`
  return r.mediaType === 'tv' ? tr(idioma, `Episodios de ${texto}`, `Episódios de ${texto}`, `${texto} episodes`) : texto
}

export default function QueVeoHoy() {
  const router = useRouter()
  const { country } = useCountry()
  const idioma = useIdioma()
  const t = useTr()
  const [paso, setPaso] = useState<Paso>('inicio')
  const [tipo, setTipo] = useState<Tipo | null>(null)
  const [compania, setCompania] = useState<Compania | null>(null)
  const [ganas, setGanas] = useState<Ganas | null>(null)
  const [duracion, setDuracion] = useState<Duracion | null>(null)
  const [ultima, setUltima] = useState<Respuestas | null>(null)
  const [resultados, setResultados] = useState<ResultadoQueVeoHoy[]>([])
  const [indice, setIndice] = useState(0)
  const [aviso, setAviso] = useState<AvisoQueVeoHoy | null>(null)
  const [abierto, setAbierto] = useState(false)

  // localStorage sólo existe en el navegador: se lee después de montar.
  useEffect(() => { setUltima(ultimasValidas()) }, [])

  const actual = resultados[indice]
  const hayOtra = indice + 1 < resultados.length && indice < OTRAS_MAXIMO

  async function buscar(r: Respuestas, repetida: boolean) {
    setPaso('buscando')
    escribir(ULTIMA_KEY, r)
    setUltima(r)
    track('que_veo_hoy_respuestas', { tipo: r.tipo, compania: r.compania, ganas: r.ganas, duracion: r.duracion, repetida })
    try {
      const qs = new URLSearchParams({
        tipo: r.tipo, compania: r.compania, ganas: r.ganas, duracion: r.duracion, pais: country, idioma,
        excluir: Object.keys(mostradas()).slice(-60).join(','),
      })
      const res = await fetch(`/api/que-veo-hoy?${qs}${paramTitulos()}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`${res.status}`)
      const cuerpo = (await res.json()) as { resultados?: ResultadoQueVeoHoy[]; aviso?: AvisoQueVeoHoy | null }
      const encontradas = cuerpo.resultados ?? []
      setAviso(cuerpo.aviso ?? null)
      if (encontradas.length === 0) { setPaso('nada'); return }
      setResultados(encontradas)
      setIndice(0)
      anotarMostrada(encontradas[0])
      track('que_veo_hoy_resultado', { intento: 1, fuente: encontradas[0].porque ? 'calificadas' : 'plataformas', media_type: encontradas[0].mediaType, media_id: encontradas[0].id, tipo: r.tipo })
      setAbierto(true)
      setPaso('inicio')
    } catch {
      setPaso('error')
    }
  }

  function elegir(ti: Tipo | null, c: Compania | null, g: Ganas | null, d: Duracion | null) {
    // Cambiar a serie con "Más de 2 h" elegido: esa opción ya no está.
    const dur = ti && d && DURACIONES_POR_TIPO[ti].includes(d) ? d : null
    setTipo(ti)
    setCompania(c)
    setGanas(g)
    setDuracion(dur)
    if (ti && c && g && dur) void buscar({ tipo: ti, compania: c, ganas: g, duracion: dur }, false)
  }

  function empezar(repetida = false) {
    track('que_veo_hoy_abierto', { desde: 'que_ver', ...(repetida ? { repetida } : {}) })
    if (repetida && ultima) { void buscar(ultima, true); return }
    setTipo(null)
    setCompania(null)
    setGanas(null)
    setDuracion(null)
    setPaso('preguntas')
  }

  function accion(nombre: 'la_veo' | 'otra' | 'guardar' | 'cerrar' | 'compartir') {
    track('que_veo_hoy_accion', { accion: nombre, intento: indice + 1, media_type: actual?.mediaType ?? null, media_id: actual?.id ?? null })
  }

  function laVeo() {
    if (!actual) return
    accion('la_veo')
    setAbierto(false)
    const url = actual.plataforma ? buildProviderUrl(actual.plataforma.id, actual.titulo, country) : null
    if (url) window.open(url, '_blank', 'noopener')
    else router.push(`/${actual.mediaType}/${actual.id}`)
  }

  function otra() {
    if (!hayOtra) return
    accion('otra')
    const siguiente = indice + 1
    setIndice(siguiente)
    anotarMostrada(resultados[siguiente])
    track('que_veo_hoy_resultado', { intento: siguiente + 1, fuente: resultados[siguiente].porque ? 'calificadas' : 'plataformas', media_type: resultados[siguiente].mediaType, media_id: resultados[siguiente].id, tipo: ultima?.tipo ?? null })
  }

  async function guardar() {
    if (!actual) return
    accion('guardar')
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { router.push('/auth'); return }
    const { error } = await supabase.from('watchlist').upsert({
      user_id: user.id, media_id: actual.id, media_type: actual.mediaType,
      title: actual.titulo, poster_path: actual.posterPath, added_at: new Date().toISOString(),
    }, { onConflict: 'user_id,media_id,media_type' })
    if (error) toast.error(t('No se pudo guardar', 'Não foi possível salvar', "Couldn't save"))
    else toast.success(t('Guardada en Ver después', 'Salvo em Ver depois', 'Added to your Watchlist'))
  }

  const chip = (activa: boolean) =>
    `rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
      activa ? 'border-[#FFFD02] bg-[#FFFD02] text-black' : 'border-[#2A2A3A] bg-[#13131A] text-white hover:border-zinc-500'
    }`

  return (
    <div className="max-w-7xl mx-auto px-4 pt-8 pb-6">
      <div className="rounded-2xl border border-[#FFFD02] bg-[#FFFD02]/5 p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Clapperboard size={20} className="text-[#FFFD02]" />
          <h1 className="flex-1 text-xl sm:text-2xl font-black text-white">{t('Recomendador de películas y series', 'Recomendador de filmes e séries', 'Movie and show recommender')}</h1>
          {paso === 'preguntas' && (
            <button
              type="button"
              onClick={() => setPaso('inicio')}
              className="inline-flex items-center gap-1 text-sm font-semibold text-[#A0A0B0] hover:text-white"
            >
              <ArrowLeft size={16} /> {t('Volver', 'Voltar', 'Back')}
            </button>
          )}
        </div>
        <p className="mt-1 text-sm text-[#A0A0B0]">{t('Cuatro preguntas y te decimos qué ver de tus plataformas.', 'Quatro perguntas e dizemos o que ver nas suas plataformas.', "Answer four questions and we'll tell you what to watch on your services.")}</p>

        {paso === 'inicio' && (
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => empezar()}
              className="rounded-full bg-[#FFFD02] px-6 py-2.5 text-sm font-bold text-black hover:bg-[#E5EB00]"
            >
              {t('Empezar', 'Começar', 'Start')}
            </button>
            {ultima && (
              <button
                type="button"
                onClick={() => empezar(true)}
                className="text-sm font-semibold text-[#FFFD02] hover:underline"
              >
                {t('¿Lo mismo que la última vez?', 'O mesmo da última vez?', 'Same as last time?')}{' '}
                <span className="font-normal text-[#A0A0B0]">
                  {[
                    TIPOS.find(x => x.id === ultima.tipo)?.texto, COMPANIAS.find(c => c.id === ultima.compania)?.texto,
                    GANAS.find(g => g.id === ultima.ganas)?.texto, TIEMPO[ultima.tipo].opciones[ultima.duracion],
                  ].map(x => x && t(...x)).join(' · ')}
                </span>
              </button>
            )}
          </div>
        )}

        {paso === 'preguntas' && (
          <div className="mt-4 space-y-4">
            <div>
              <p className="mb-2 text-sm font-semibold text-white">{t('¿Película o serie?', 'Filme ou série?', 'Movie or show?')}</p>
              <div className="flex flex-wrap gap-2">
                {TIPOS.map(x => (
                  <button key={x.id} type="button" onClick={() => elegir(x.id, compania, ganas, duracion)} className={chip(tipo === x.id)}>{t(...x.texto)}</button>
                ))}
              </div>
            </div>
            {/* El resto, recién con el tipo: de él depende la pregunta del tiempo. */}
            {tipo && (
              <>
                <div>
                  <p className="mb-2 text-sm font-semibold text-white">{t('¿Con quién?', 'Com quem?', 'Who with?')}</p>
                  <div className="flex flex-wrap gap-2">
                    {COMPANIAS.map(c => (
                      <button key={c.id} type="button" onClick={() => elegir(tipo, c.id, ganas, duracion)} className={chip(compania === c.id)}>{t(...c.texto)}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-sm font-semibold text-white">{t('¿Qué tenés ganas?', 'Está a fim de quê?', 'What are you in the mood for?')}</p>
                  <div className="flex flex-wrap gap-2">
                    {GANAS.map(g => (
                      <button key={g.id} type="button" onClick={() => elegir(tipo, compania, g.id, duracion)} className={chip(ganas === g.id)}>{t(...g.texto)}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-sm font-semibold text-white">{t(...TIEMPO[tipo].pregunta)}</p>
                  <div className="flex flex-wrap gap-2">
                    {DURACIONES_POR_TIPO[tipo].map(d => (
                      <button key={d} type="button" onClick={() => elegir(tipo, compania, ganas, d)} className={chip(duracion === d)}>{t(...(TIEMPO[tipo].opciones[d] ?? ['', '', '']))}</button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {paso === 'buscando' && (
          <p className="mt-4 flex items-center gap-2 text-sm text-[#A0A0B0]">
            <Loader2 size={16} className="animate-spin text-[#FFFD02]" /> {t('Buscando en tus plataformas…', 'Procurando nas suas plataformas…', 'Searching your services…')}
          </p>
        )}

        {(paso === 'nada' || paso === 'error') && (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-[#A0A0B0]">
              {paso === 'nada'
                ? t('No encontramos nada con eso en tus plataformas. Probá con otras respuestas.', 'Não encontramos nada assim nas suas plataformas. Tente outras respostas.', "We couldn't find anything like that on your services. Try different answers.")
                : t('No pudimos buscar. Probá de nuevo.', 'Não conseguimos buscar. Tente de novo.', "We couldn't search. Please try again.")}
            </p>
            <button type="button" onClick={() => setPaso('preguntas')} className="rounded-full border border-[#FFFD02] px-5 py-2 text-sm font-bold text-[#FFFD02]">
              {paso === 'nada' ? t('Cambiar respuestas', 'Mudar respostas', 'Change answers') : t('Probar de nuevo', 'Tentar de novo', 'Try again')}
            </button>
          </div>
        )}
      </div>

      {abierto && actual && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-[#0A0A0F]">
          {(actual.backdropPath || actual.posterPath) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`https://image.tmdb.org/t/p/w780${actual.backdropPath ?? actual.posterPath}`}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-30 blur-2xl"
            />
          )}
          <div className="relative flex items-center justify-between p-4">
            <button
              type="button"
              onClick={() => { accion('cerrar'); setAbierto(false) }}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-white"
            >
              <ArrowLeft size={20} /> {t('Volver', 'Voltar', 'Back')}
            </button>
            <button type="button" onClick={() => { accion('cerrar'); setAbierto(false) }} aria-label={t('Cerrar', 'Fechar', 'Close')} className="text-white">
              <X size={28} />
            </button>
          </div>
          <div className="relative flex flex-1 flex-col items-center overflow-y-auto px-4">
            {aviso === 'series_largas' && (
              <p role="status" className="mb-4 max-w-md text-center text-sm font-semibold text-[#FFFD02]">
                {t('No encontramos series cortas de terror, te mostramos algunas con episodios más largos', 'Não encontramos séries curtas de terror, então mostramos algumas com episódios mais longos', "We couldn't find any horror shows with short episodes, so here are some with longer ones")}
              </p>
            )}
            {actual.posterPath && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`https://image.tmdb.org/t/p/w500${actual.posterPath}`}
                alt={actual.titulo}
                className="w-[min(60vw,280px)] rounded-2xl shadow-2xl"
              />
            )}
            <h2 className="mt-5 text-center text-2xl font-black text-white">{actual.titulo}</h2>
            <p className="mt-1 text-sm text-[#A0A0B0]">
              {[actual.anio, duracionTexto(actual, idioma), actual.nota > 0 ? `★ ${actual.nota.toFixed(1)}` : null].filter(Boolean).join(' · ')}
            </p>
            {actual.plataforma && (
              <p className="mt-3 text-base font-semibold text-white">
                {actual.porque ? t(`En ${actual.plataforma.nombre}`, `Disponível ${enPlataformaPt(actual.plataforma.nombre)}`, `On ${actual.plataforma.nombre}`) : t(`Popular en ${actual.plataforma.nombre}`, `Popular ${enPlataformaPt(actual.plataforma.nombre)}`, `Popular on ${actual.plataforma.nombre}`)}
              </p>
            )}
            {actual.porque && (
              <p className="mt-2 text-center text-base font-semibold text-[#FFFD02]">{t('Porque te gustó', 'Porque você gostou de', 'Because you liked')} {actual.porque}</p>
            )}
          </div>
          <div className="relative mx-auto w-full max-w-md space-y-3 p-4">
            <button type="button" onClick={laVeo} className="w-full rounded-full bg-[#FFFD02] py-3 text-base font-bold text-black">
              {t('La veo', 'Vou ver', "I'll watch it")}
            </button>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={otra}
                disabled={!hayOtra}
                className="flex-1 rounded-full border border-[#FFFD02] py-3 text-sm font-bold text-[#FFFD02] disabled:opacity-40"
              >
                {hayOtra ? t('Otra', 'Outra opção', 'Another one') : t('No hay más por hoy', 'Não há mais por hoje', "That's all for today")}
              </button>
              <button
                type="button"
                onClick={() => void guardar()}
                className="flex-1 rounded-full border border-[#FFFD02] py-3 text-sm font-bold text-[#FFFD02]"
              >
                {t('Guardar para después', 'Salvar para depois', 'Save for later')}
              </button>
            </div>
            <div className="flex justify-center" onClickCapture={() => accion('compartir')}>
              <CompartirHistoria
                que="que_veo_hoy"
                contenido={`${actual.mediaType}/${actual.id}`}
                desde="que_veo_hoy"
                imagen={`${mediaImagePath(actual.mediaType, actual.id, 'historia', idioma)}&jpg=1`}
                mensaje={`${t('Hoy veo', 'Hoje vou ver', "Today I'm watching")} ${actual.titulo}`}
                etiqueta={t('Compartir', 'Compartilhar', 'Share')}
                className="inline-flex items-center gap-1.5 py-1 text-sm font-semibold text-[#FFFD02] hover:underline disabled:opacity-50"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
