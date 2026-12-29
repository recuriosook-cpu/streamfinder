import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import HomeClient from '@/components/HomeClient'
import PortadaPublica from '@/components/PortadaPublica'
import { obtenerPostersPopulares } from './descargar/posters'
import { alternativasDe, tr, localeOg, type Idioma } from '@/lib/idioma'
import { guiasRecientes, resenasDestacadas, ultimasRecomendaciones } from '@/lib/portada-contenido'

/** El inicio en castellano (`/`) o en portugués (`/pt`). El porqué de todo está en `app/page.tsx`. */
export interface Props {
  searchParams: Promise<{ explorar?: string | string[] }>
}

export function metadataInicio(idioma: Idioma): Metadata {
  const title = tr(idioma, 'Glynbox — Descubrí qué ver en tus plataformas', 'Glynbox — Descubra o que ver nas suas plataformas', 'Glynbox — Find What to Watch on Your Streaming Services')
  const description = tr(
    idioma,
    'Glynbox es una app gratuita para encontrar películas y series según tus plataformas de streaming, calificar lo que viste y recibir recomendaciones a tu medida.',
    'O Glynbox é um app gratuito para encontrar filmes e séries de acordo com suas plataformas de streaming, dar nota ao que você viu e receber recomendações sob medida.',
    "Glynbox is a free app for finding movies and shows on your streaming services, rating what you've watched, and getting recommendations tailored to you.",
  )
  const canonical = tr(idioma, 'https://www.glynbox.com', 'https://www.glynbox.com/pt', 'https://www.glynbox.com/en')
  return {
    title: { absolute: title },
    description,
    // También para `?explorar=1`, que es la misma portada.
    alternates: { canonical, languages: alternativasDe('/') },
    ...(idioma !== 'es' ? { openGraph: { type: 'website', ...localeOg(idioma), siteName: 'Glynbox', url: canonical, title, description, images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }] } } : {}),
  }
}

function tieneSesion(nombres: string[]): boolean {
  return nombres.some(n => n.startsWith('sb-') && /-auth-token(\.\d+)?$/.test(n))
}

export default async function ContenidoInicio({ searchParams, idioma }: Props & { idioma: Idioma }) {
  const [almacen, query] = await Promise.all([cookies(), searchParams])

  if (tieneSesion(almacen.getAll().map(c => c.name)) || query.explorar === '1') {
    return <HomeClient />
  }

  const [posters, resenas, recomendaciones] = await Promise.all([
    obtenerPostersPopulares(idioma),
    resenasDestacadas(6, idioma),
    ultimasRecomendaciones(8, idioma),
  ])
  return (
    <>
      <link rel="preconnect" href="https://image.tmdb.org" />
      <PortadaPublica posters={posters} resenas={resenas} recomendaciones={recomendaciones} guias={guiasRecientes(4, idioma)} idioma={idioma} />
    </>
  )
}
