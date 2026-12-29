'use client'

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useRouter } from '@/components/useRouter'
import { toast } from 'sonner'
import { Check, CheckCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { todasLasFilas } from '@/lib/todas-las-filas'
import { sinEstrenar, type TmdbSeason } from '@/lib/seasons'
import { claveCapitulo, progresoSerie, textoProgreso } from '@/lib/episodios-vistos'
import { useIdioma, useTr } from '@/components/useIdioma'

/**
 * Capítulos vistos en la web: tildes por capítulo, marcar o desmarcar la
 * temporada entera y el progreso de la serie. Tabla `episodios_vistos` (ver
 * `lib/episodios-vistos.ts`), la misma que usa la app.
 *
 * Todo se carga en el navegador: la ficha y la temporada se cachean en la CDN
 * y se generan como anónimo, así que el HTML no lleva nada de esto (Google ve
 * la página igual que antes). Hasta saber quién es, no se muestra nada.
 */

interface Contexto {
  listo: boolean
  userId: string | null
  vistos: Set<string>
  /** Marca o desmarca capítulos de una temporada. Sin sesión, lleva a iniciarla. */
  marcar: (temporada: number, capitulos: number[], visto: boolean) => void
}

const VistosContext = createContext<Contexto | null>(null)

export function EpisodiosVistosProvider({ serieId, children }: { serieId: number; children: ReactNode }) {
  const router = useRouter()
  const t = useTr()
  const [supabase] = useState(createClient)
  const [listo, setListo] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const [vistos, setVistos] = useState<Set<string>>(new Set())

  useEffect(() => {
    let vivo = true
    const traer = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { user: null, filas: [] }
      // De a páginas: hay series con más de 1.000 capítulos.
      const filas = await todasLasFilas<{ temporada: number; capitulo: number }>((d, h) => supabase
        .from('episodios_vistos')
        .select('temporada, capitulo')
        .eq('user_id', user.id)
        .eq('serie_id', serieId)
        .order('temporada').order('capitulo').range(d, h)
      ).catch(e => { console.error('[episodios_vistos] traer:', e); return [] })
      return { user: user.id, filas }
    }
    traer()
      .then(({ user, filas }) => {
        if (!vivo) return
        setUserId(user)
        setVistos(new Set(filas.map(f => claveCapitulo(f.temporada, f.capitulo))))
        setListo(true)
      })
      .catch(err => {
        console.error('[episodios_vistos] traer:', err)
        if (vivo) setListo(true)
      })
    return () => { vivo = false }
  }, [supabase, serieId])

  /** Cambia acá primero y guarda después; si falla, deshace sólo ese cambio y avisa. */
  const marcar = useCallback((temporada: number, capitulos: number[], visto: boolean) => {
    if (!userId) { router.push('/auth'); return }
    if (capitulos.length === 0) return
    const claves = capitulos.map(c => claveCapitulo(temporada, c))
    const poner = (marcado: boolean) => setVistos(prev => {
      const s = new Set(prev)
      for (const k of claves) {
        if (marcado) s.add(k)
        else s.delete(k)
      }
      return s
    })
    poner(visto)

    const guardar = visto
      ? supabase.from('episodios_vistos').upsert(
          capitulos.map(capitulo => ({ user_id: userId, serie_id: serieId, temporada, capitulo })),
          // Ya marcado: queda como está, con su fecha original.
          { onConflict: 'user_id,serie_id,temporada,capitulo', ignoreDuplicates: true },
        )
      : supabase.from('episodios_vistos').delete()
          .eq('user_id', userId).eq('serie_id', serieId)
          .eq('temporada', temporada).in('capitulo', capitulos)

    Promise.resolve(guardar).then(({ error }) => {
      if (!error) return
      console.error('[episodios_vistos] guardar:', error)
      poner(!visto)
      toast.error(t('No pudimos guardar los capítulos vistos. Probá de nuevo.', 'Não conseguimos salvar os episódios vistos. Tente de novo.', "We couldn't save your watched episodes. Please try again."))
    })
  }, [userId, supabase, serieId, router, t])

  return (
    <VistosContext.Provider value={{ listo, userId, vistos, marcar }}>
      {children}
    </VistosContext.Provider>
  )
}

/**
 * "Viste 14 de 30 capítulos · Vas por T2 E4", con una barrita. Sin los
 * Especiales. Si todavía no marcó ninguno (o no hay sesión), no ocupa lugar.
 */
export function ProgresoSerie({ seasons }: { seasons: TmdbSeason[] | null | undefined }) {
  const ctx = useContext(VistosContext)
  const idioma = useIdioma()
  if (!ctx?.listo || !ctx.userId) return null
  const p = progresoSerie(seasons, ctx.vistos)
  if (p.vistos === 0 || p.total === 0) return null
  return (
    <div className="mb-3">
      <p className="text-sm text-[#A0A0B0]">{textoProgreso(p, idioma)}</p>
      <div className="mt-1.5 h-1 rounded-full bg-[#2A2A3A] overflow-hidden max-w-sm">
        <div className="h-1 rounded-full bg-[#FFFD02]" style={{ width: `${Math.min(100, (p.vistos / p.total) * 100)}%` }} />
      </div>
    </div>
  )
}

/**
 * El tilde de visto de un capítulo. Sólo en los ya estrenados (la fecha se
 * mira en el navegador: la página puede estar cacheada desde ayer).
 */
export function TildeVisto({ temporada, capitulo, airDate }: { temporada: number; capitulo: number; airDate: string | null }) {
  const ctx = useContext(VistosContext)
  const t = useTr()
  if (!ctx?.listo || sinEstrenar({ air_date: airDate })) return null
  const visto = ctx.vistos.has(claveCapitulo(temporada, capitulo))
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={visto}
      aria-label={t(`Marcar el capítulo ${capitulo} como visto`, `Marcar o episódio ${capitulo} como visto`, `Mark episode ${capitulo} as watched`)}
      title={visto ? t('Visto', 'Visto', 'Watched') : t('Marcar como visto', 'Marcar como visto', 'Mark as watched')}
      onClick={() => ctx.marcar(temporada, [capitulo], !visto)}
      className={`shrink-0 flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
        visto
          ? 'bg-[#FFFD02] border-[#FFFD02] text-black hover:bg-[#E5EB00]'
          : 'border-[#3A3A4A] text-[#A0A0B0] hover:border-zinc-400 hover:text-white'
      }`}
    >
      <Check size={18} strokeWidth={visto ? 3 : 2} />
    </button>
  )
}

/**
 * "Marcar todos" / "Desmarcar todos": la temporada entera, sólo los capítulos
 * ya estrenados. Desmarca cuando ya están todos vistos.
 */
export function MarcarTemporada({
  temporada,
  episodios,
}: {
  temporada: number
  episodios: { episode_number: number; air_date: string | null }[]
}) {
  const ctx = useContext(VistosContext)
  const t = useTr()
  if (!ctx?.listo) return null
  const estrenados = episodios.filter(e => !sinEstrenar(e)).map(e => e.episode_number)
  if (estrenados.length === 0) return null
  const todos = estrenados.every(n => ctx.vistos.has(claveCapitulo(temporada, n)))
  const alternar = () => {
    if (todos) ctx.marcar(temporada, estrenados, false)
    else ctx.marcar(temporada, estrenados.filter(n => !ctx.vistos.has(claveCapitulo(temporada, n))), true)
  }
  return (
    <button
      type="button"
      onClick={alternar}
      aria-label={todos
        ? t('Desmarcar los capítulos vistos de la temporada', 'Desmarcar os episódios vistos da temporada', "Unmark this season's watched episodes")
        : t('Marcar la temporada entera como vista', 'Marcar a temporada inteira como vista', 'Mark the whole season as watched')}
      className={`inline-flex items-center gap-1.5 text-sm transition-colors ${todos ? 'text-[#FFFD02] hover:text-[#E5EB00]' : 'text-[#A0A0B0] hover:text-white'}`}
    >
      <CheckCheck size={18} />
      {todos ? t('Desmarcar todos', 'Desmarcar todos', 'Unmark all') : t('Marcar todos', 'Marcar todos', 'Mark all')}
    </button>
  )
}
