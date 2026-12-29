import type { Metadata } from 'next'
import { connection } from 'next/server'
import { alternativasDe, tr, type Idioma } from '@/lib/idioma'
import { titulosEn } from '@/lib/titulos-idioma'
import RuletaClient, { type PeliculaRuleta } from './RuletaClient'

const LISTA_ID = 'be143bb8-18e8-4982-8ceb-982ecb7cc39a'

/** La ruleta en castellano (`/ruleta`) o en portugués (`/pt/ruleta`). */
export function metadataRuleta(idioma: Idioma): Metadata {
  const t = (es: string, pt: string, en: string) => tr(idioma, es, pt, en)
  const url = t('https://www.glynbox.com/ruleta', 'https://www.glynbox.com/pt/ruleta', 'https://www.glynbox.com/en/ruleta')
  return {
    title: t('La Ruleta de Glynbox — ¿Qué película ver hoy? Girá y descubrilo', 'A Roleta do Glynbox — Que filme ver hoje? Gire e descubra', 'The Glynbox Roulette — What Movie Should You Watch Today? Spin and Find Out'),
    description: t(
      'Girá la ruleta y dejá que el azar elija entre las 250 mejores películas de todos los tiempos. Ideal para cuando no sabés qué ver.',
      'Gire a roleta e deixe a sorte escolher entre os 250 melhores filmes de todos os tempos. Ideal para quando você não sabe o que ver.',
      "Spin the wheel and let chance choose from the 250 best movies of all time. Perfect for when you can't decide what to watch.",
    ),
    alternates: { canonical: url, languages: alternativasDe('/ruleta') },
    openGraph: {
      type: 'website',
      url,
      siteName: 'Glynbox',
      locale: t('es_AR', 'pt_BR', 'en_US'),
      title: t('La Ruleta de Glynbox', 'A Roleta do Glynbox', 'The Glynbox Roulette'),
      description: t('Girá la ruleta y descubrí qué película del Top 250 te toca ver hoy.', 'Gire a roleta e descubra qual filme do Top 250 você vai ver hoje.', 'Spin the wheel and find out which Top 250 movie you should watch today.'),
      images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }],
    },
  }
}

async function peliculas(idioma: Idioma): Promise<PeliculaRuleta[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const clave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !clave) return []
  try {
    const res = await fetch(
      `${url}/rest/v1/list_items?select=media_id,title,poster_path,position&list_id=eq.${LISTA_ID}&media_type=eq.movie&order=position&limit=1000`,
      { headers: { apikey: clave, Authorization: `Bearer ${clave}` }, next: { revalidate: 3600 } },
    )
    if (!res.ok) return []
    const filas = (await res.json()) as { media_id: number; title: string; poster_path: string | null }[]
    // El puesto sale del orden y no de `position`, que puede empezar en 0 o en 1.
    // En portugués y en inglés, el título y el póster son los de TMDB: la lista los guarda en castellano.
    const tmdb = idioma === 'es' ? {} : await titulosEn(filas.map(f => ({ tipo: 'movie' as const, id: f.media_id })), idioma)
    return filas.map((f, i) => ({ id: f.media_id, titulo: tmdb[`movie/${f.media_id}`]?.titulo ?? f.title, poster: tmdb[`movie/${f.media_id}`]?.poster ?? f.poster_path, puesto: i + 1 }))
  } catch {
    return []
  }
}

export default async function ContenidoRuleta({ idioma }: { idioma: Idioma }) {
  await connection()
  const lista = await peliculas(idioma)
  return (
    <>
      <link rel="preconnect" href="https://image.tmdb.org" />
      <RuletaClient peliculas={lista} />
    </>
  )
}
