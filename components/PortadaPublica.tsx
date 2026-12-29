import Link from '@/components/Enlace'
import { BadgesTiendas } from '@/components/BadgesTiendas'
import { MosaicoPosters } from '@/app/descargar/MosaicoPosters'
import PortadaContenido from '@/components/PortadaContenido'
import { tr, type Idioma } from '@/lib/idioma'
import type { GuideFrontmatter } from '@/lib/guides'
import type { RecomendacionPortada, ResenaPortada } from '@/lib/portada-contenido'

/**
 * La portada de www.glynbox.com para quien no tiene sesión.
 *
 * Existe por la verificación de marca de Google (el "Continuar con Google"):
 * la rechazaron porque la página principal pedía iniciar sesión, no explicaba
 * para qué es la app y no mostraba claramente el nombre "Glynbox". Esta
 * portada dice el nombre en texto (no sólo en el logo), explica la app en dos
 * líneas, lleva a las tiendas y deja a la vista Privacidad y Términos, los dos
 * links que Google pide en la pantalla de consentimiento.
 *
 * Es un Server Component a propósito: el HTML sale con todo el contenido ya
 * escrito, así lo lee igual un verificador, Googlebot o un navegador sin
 * JavaScript. La portada anterior se armaba entera en el navegador.
 *
 * Reusa las piezas de `/descargar` (los badges oficiales y el mosaico), pero
 * no la pantalla: aquella es de campañas, cuenta sus visitas en
 * `descargar_viewed` y no nombra la app.
 *
 * Debajo del encabezado va contenido propio (`PortadaContenido`): reseñas de
 * la comunidad, recomendaciones de Fer y guías. Lo pidió la revisión de
 * AdSense: sólo el encabezado y posters de TMDB es "contenido de poco valor".
 */

/** La marca de los links a las tiendas, para separar estas descargas en Play y App Store. */
const MARCA = { medio: 'web', campana: 'portada' } as const

export default function PortadaPublica({
  posters,
  resenas,
  recomendaciones,
  guias,
  idioma,
}: {
  posters: string[]
  resenas: ResenaPortada[]
  recomendaciones: RecomendacionPortada[]
  guias: GuideFrontmatter[]
  idioma: Idioma
}) {
  const t = (es: string, pt: string, en: string) => tr(idioma, es, pt, en)
  const claseLegal =
    'text-[#A0A0B0] underline decoration-[#2A2A3A] underline-offset-4 transition-colors hover:text-white'

  return (
    <main className="relative flex min-h-[calc(100svh-64px)] w-full flex-col overflow-hidden bg-[#0A0A0F] text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[55vh]"
        style={{
          background:
            'radial-gradient(ellipse 120% 70% at 50% 0%, rgba(255,253,2,0.13) 0%, rgba(255,253,2,0.04) 38%, rgba(10,10,15,0) 72%)',
        }}
      />

      <div className="relative z-10 mx-auto flex w-full max-w-xl flex-col items-center px-6 pt-12 text-center sm:pt-16">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo.png"
          alt=""
          width={2098}
          height={437}
          style={{ height: '40px', width: 'auto', objectFit: 'contain' }}
        />

        <h1 className="mt-8 text-[2.5rem] font-bold leading-none tracking-tight sm:text-[3.25rem]">
          Glynbox
        </h1>
        <p className="mt-3 text-lg font-semibold text-[#FFFD02] sm:text-xl">
          {t('Descubrí qué ver en tus plataformas', 'Descubra o que ver nas suas plataformas', 'Find what to watch on your streaming services')}
        </p>

        <p className="mt-5 max-w-md text-[0.975rem] leading-relaxed text-[#C8C8D2] sm:text-base">
          {t(
            'Glynbox es una app gratuita para encontrar películas y series según las plataformas que tenés (Netflix, Disney+, Prime Video y más). Calificá lo que viste y recibí recomendaciones a tu medida.',
            'O Glynbox é um app gratuito para encontrar filmes e séries de acordo com as plataformas que você tem (Netflix, Disney+, Prime Video e mais). Dê nota ao que você viu e receba recomendações sob medida.',
            "Glynbox is a free app for finding movies and shows on the services you have (Netflix, Disney+, Prime Video, and more). Rate what you've watched and get recommendations tailored to you.",
          )}
        </p>

        <div className="mt-8">
          <BadgesTiendas dispositivo="desktop" tamano="normal" marca={MARCA} />
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm">
          <Link href="/auth" className="font-semibold text-white hover:text-[#FFFD02]">
            {t('Entrar desde el navegador', 'Entrar pelo navegador', 'Continue in browser')}
          </Link>
          <Link href="/?explorar=1" className="text-[#A0A0B0] hover:text-white">
            {t('Explorar sin cuenta', 'Explorar sem conta', 'Browse without an account')}
          </Link>
        </div>
      </div>

      <PortadaContenido resenas={resenas} recomendaciones={recomendaciones} guias={guias} idioma={idioma} />

      <div className="relative mt-10 flex h-48 min-h-0 sm:h-56">
        <MosaicoPosters posters={posters} />
      </div>

      <nav
        aria-label={t('Legales', 'Informações legais', 'Legal')}
        className="relative z-10 mx-auto mt-auto flex flex-wrap justify-center gap-x-6 gap-y-2 px-6 py-8 text-sm"
      >
        <Link href="/privacidad" className={claseLegal}>{t('Política de privacidad', 'Política de privacidade', 'Privacy Policy')}</Link>
        <Link href="/terminos" className={claseLegal}>{t('Términos y condiciones', 'Termos e condições', 'Terms of Service')}</Link>
        <Link href="/sobre" className={claseLegal}>{t('Sobre Glynbox', 'Sobre o Glynbox', 'About Glynbox')}</Link>
        <Link href="/contacto" className={claseLegal}>{t('Contacto', 'Contato', 'Contact')}</Link>
        <Link href="/soporte" className={claseLegal}>{t('Soporte', 'Suporte', 'Support')}</Link>
      </nav>
    </main>
  )
}
