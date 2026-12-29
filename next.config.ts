import type { NextConfig } from "next";
import withPWA from "@ducanh2912/next-pwa";
import createMDX from "@next/mdx";
import { PAGINAS_ESTRENOS } from "./lib/estrenos-paginas";
import { COOKIE_IDIOMA, SECCIONES_PT } from "./lib/idioma";

/**
 * Las páginas con versión en portugués, como `source`: la portada y todas las
 * secciones. `auth` va sola (`/auth/callback` no es una página) y en `guias`
 * quedan afuera las imágenes de `public/guias`.
 */
const RUTAS_CON_PT = [
  { source: '/', destination: '/pt' },
  { source: `/:seccion(${SECCIONES_PT.join('|')})`, destination: '/pt/:seccion' },
  { source: '/guias/:slug([^/.]+)', destination: '/pt/guias/:slug' },
  { source: `/:seccion(${SECCIONES_PT.filter(s => s !== 'auth' && s !== 'guias').join('|')})/:resto+`, destination: '/pt/:seccion/:resto+' },
]

/** Rastreadores y vistas previas: nunca se redirigen, tienen que poder ver las dos versiones. */
const ROBOT = '.*(?:[Bb][Oo][Tt]|[Cc]rawl|[Ss]pider|[Ss]lurp|Google-|GoogleOther|Mediapartners|facebookexternalhit|meta-external|Lighthouse|[Hh]eadless).*'

const nextConfig: NextConfig = {
  pageExtensions: ['ts', 'tsx', 'js', 'jsx', 'md', 'mdx'],
  // Metadata siempre en el <head>, para todos. Por defecto Next la manda en
  // streaming (al final del <body>) a quien no esté en su lista de bots, y
  // Googlebot no está: le llegaban el <title> y la canonical dentro del body,
  // donde Google ignora la canonical. Además la CDN cachea la ficha sin mirar
  // el user agent, así que según quién la pidiera primero quedaba una versión
  // u otra. Con /.*/ todos reciben el mismo HTML. Cuesta poco: la página
  // espera los mismos datos de TMDB que la metadata.
  htmlLimitedBots: /.*/,
  // Las imágenes de compartir (lib/share-image.tsx) leen las fuentes y el logo
  // del disco en runtime. El rastreo de archivos suele encontrarlos solo; esto
  // lo asegura, porque si faltan cada imagen da 500.
  outputFileTracingIncludes: {
    '/api/share/**': ['./assets/share-fonts/**/*', './public/logo.png', './public/guias/**/*', './content/guides/**/*'],
    '/api/guias/**': ['./public/guias/**/*', './content/guides/**/*'],
    // El texto de las respuestas en guías lleva el título de la guía (`lib/notification-content.ts`).
    '/api/push/**': ['./content/guides/**/*'],
    '/api/notifications/**': ['./content/guides/**/*'],
    // La portada y las fichas son dinámicas y leen las guías del disco en
    // runtime (`lib/portada-contenido.ts`, `lib/guias-relacionadas.ts`).
    '/': ['./content/guides/**/*'],
    '/movie/**': ['./content/guides/**/*'],
    '/tv/**': ['./content/guides/**/*'],
    '/en/movie/**': ['./content/guides/**/*'],
    '/en/tv/**': ['./content/guides/**/*'],
    '/pt': ['./content/guides/**/*'],
    '/pt/**': ['./content/guides/**/*'],
  },
  async redirects() {
    return [
      // glynbox.com → www, salvo /.well-known/. Antes lo hacía el dominio en
      // Vercel, pero esa redirección corre antes que todo y no admite
      // excepciones: Android no sigue redirecciones al verificar los App Links,
      // así que los links a glynbox.com no abrían la app (Play Console lo
      // marcaba). Ver public/.well-known/README.md.
      {
        source: '/:path((?!\\.well-known/).*)',
        has: [{ type: 'host', value: 'glynbox.com' }],
        destination: 'https://www.glynbox.com/:path',
        permanent: true,
      },
      { source: '/siguiendo', destination: '/comunidad', permanent: true },
      { source: '/pt/siguiendo', destination: '/pt/comunidad', permanent: true },
      // Ids de ficha con ceros adelante (`/movie/027205`) a la URL sin ceros.
      // Acá y no en la página: el `loading.tsx` raíz hace que la página empiece
      // a mandar el HTML (con 200) antes de poder redirigir, y la redirección
      // quedaba en el navegador. Ver `lib/ficha-id.ts`.
      { source: '/:tipo(movie|tv|actor|director)/:ceros(0+):id(\\d+)', destination: '/:tipo/:id', permanent: true },
      { source: '/tv/:ceros(0+):id(\\d+)/temporada/:n', destination: '/tv/:id/temporada/:n', permanent: true },
      { source: '/tv/:id(\\d+)/temporada/:ceros(0+):n(\\d+)', destination: '/tv/:id/temporada/:n', permanent: true },
      // Lo mismo en las fichas en inglés.
      { source: '/en/:tipo(movie|tv)/:ceros(0+):id(\\d+)', destination: '/en/:tipo/:id', permanent: true },
      { source: '/en/tv/:ceros(0+):id(\\d+)/season/:n', destination: '/en/tv/:id/season/:n', permanent: true },
      { source: '/en/tv/:id(\\d+)/season/:ceros(0+):n(\\d+)', destination: '/en/tv/:id/season/:n', permanent: true },
      // Y en portugués.
      { source: '/pt/:tipo(movie|tv|actor|director)/:ceros(0+):id(\\d+)', destination: '/pt/:tipo/:id', permanent: true },
      { source: '/pt/tv/:ceros(0+):id(\\d+)/temporada/:n', destination: '/pt/tv/:id/temporada/:n', permanent: true },
      { source: '/pt/tv/:id(\\d+)/temporada/:ceros(0+):n(\\d+)', destination: '/pt/tv/:id/temporada/:n', permanent: true },
      // El sitio en portugués, solo: a quien lo eligió a mano (la cookie de
      // `lib/idioma-elegido.ts`) y a quien entra desde Brasil o Portugal sin
      // haber elegido otro. Vercel lo resuelve antes de la CDN, sin ejecutar
      // una función, y la copia en castellano de la CDN no cambia. A los
      // robots nunca: Google tiene que ver cada versión en su dirección.
      // Las páginas en inglés (`/en/...`) no se redirigen: son una elección.
      ...RUTAS_CON_PT.flatMap(ruta => [
        {
          ...ruta,
          has: [{ type: 'cookie' as const, key: COOKIE_IDIOMA, value: 'pt' }],
          missing: [{ type: 'header' as const, key: 'user-agent', value: ROBOT }],
          permanent: false,
        },
        {
          ...ruta,
          has: [{ type: 'header' as const, key: 'x-vercel-ip-country', value: '(?:BR|PT)' }],
          missing: [
            { type: 'cookie' as const, key: COOKIE_IDIOMA },
            { type: 'header' as const, key: 'user-agent', value: ROBOT },
          ],
          permanent: false,
        },
      ]),
    ]
  },
  async rewrites() {
    return [
      // public/ no sirve index.html al pedir la carpeta: la página de soporte de
      // Potion Bottle (la que figura en las tiendas) se pide sin el archivo.
      { source: '/potion-bottle', destination: '/potion-bottle/index.html' },
      // Estrenos: sólo las combinaciones de plataforma y país que existen.
      { source: `/estrenos/:pagina((?!(?:${PAGINAS_ESTRENOS.map(p => `${p.plataforma.slug}/${p.pais.slug}`).join('|')})$).+)`, destination: '/_ficha-inexistente' },
      // Fichas con un id que no es un número (`/movie/abc`, `/movie/27205-origen`):
      // a una ruta que no existe, para que salgan con 404 de verdad. Desde la
      // página no se puede, por lo mismo que las redirecciones de arriba.
      { source: '/:tipo(movie|tv|actor|director)/:id((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
      // `(?:/|$)` y no `$`: el `$` mira el final de toda la URL, no del tramo.
      { source: '/:tipo(movie|tv|actor|director)/:id((?!\\d+(?:/|$))[^/]+)/:resto*', destination: '/_ficha-inexistente' },
      { source: '/tv/:id(\\d+)/temporada/:n((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
      // Lo mismo en las fichas en inglés.
      { source: '/en/:tipo(movie|tv)/:id((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
      { source: '/en/:tipo(movie|tv)/:id((?!\\d+(?:/|$))[^/]+)/:resto*', destination: '/_ficha-inexistente' },
      { source: '/en/tv/:id(\\d+)/season/:n((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
      // Y en portugués.
      { source: `/pt/estrenos/:pagina((?!(?:${PAGINAS_ESTRENOS.map(p => `${p.plataforma.slug}/${p.pais.slug}`).join('|')})$).+)`, destination: '/_ficha-inexistente' },
      { source: '/pt/:tipo(movie|tv|actor|director)/:id((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
      { source: '/pt/:tipo(movie|tv|actor|director)/:id((?!\\d+(?:/|$))[^/]+)/:resto*', destination: '/_ficha-inexistente' },
      { source: '/pt/tv/:id(\\d+)/temporada/:n((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
    ]
  },
  async headers() {
    return [
      {
        // Android exige `application/json` para verificar los App Links. Next
        // sirve el archivo desde public/ pero, al no tener extensión conocida
        // en algunos entornos, puede mandarlo como texto plano y la
        // verificación falla sin decir por qué.
        source: '/.well-known/assetlinks.json',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
      {
        // Lo mismo para iOS: el archivo no tiene extensión y Apple lo quiere
        // como JSON. Ver public/.well-known/README.md.
        source: '/.well-known/apple-app-site-association',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
      // Las fichas del catálogo se cachean 24 h en la CDN de Vercel y no con
      // ISR: las escrituras de ISR se cobran y los bots generan fichas nuevas
      // sin parar (ver el comentario de app/movie/[id]/ficha.tsx). Este header
      // sólo lo lee Vercel: no llega al navegador ni a otros CDN.
      // Las fichas en inglés (`/en/...`) y en portugués (`/pt/...`), igual.
      ...['/movie/:id(\\d+)', '/tv/:id(\\d+)', '/tv/:id(\\d+)/temporada/:n(\\d+)', '/actor/:id(\\d+)', '/director/:id(\\d+)',
        '/en/movie/:id(\\d+)', '/en/tv/:id(\\d+)', '/en/tv/:id(\\d+)/season/:n(\\d+)',
        '/pt/movie/:id(\\d+)', '/pt/tv/:id(\\d+)', '/pt/tv/:id(\\d+)/temporada/:n(\\d+)', '/pt/actor/:id(\\d+)', '/pt/director/:id(\\d+)'].map(source => ({
        source,
        headers: [{ key: 'Vercel-CDN-Cache-Control', value: 'max-age=86400' }],
      })),
      // La ruleta: la lista del Top 250 cambia muy de vez en cuando. Una hora
      // en la CDN (sin ISR), lo mismo que guarda los ítems en el Data Cache.
      ...['/ruleta', '/pt/ruleta'].map(source => ({ source, headers: [{ key: 'Vercel-CDN-Cache-Control', value: 'max-age=3600' }] })),
      // El Wrapped: 10 minutos en la CDN (sin ISR). En diciembre los datos cambian
      // mientras la gente marca lo que ve. Ver app/wrapped/[usuario]/[anio]/wrapped.tsx.
      ...['/wrapped/:usuario/:anio(\\d{4})', '/en/wrapped/:usuario/:anio(\\d{4})', '/pt/wrapped/:usuario/:anio(\\d{4})'].map(source => ({
        source,
        headers: [{ key: 'Vercel-CDN-Cache-Control', value: 'max-age=600' }],
      })),
      // La etiqueta de la ficha de cada película y serie, para poder borrar su
      // copia de la CDN (`tagFicha` en lib/creator-recommendations.ts): el
      // panel de recomendaciones la purga al cargar o borrar una.
      // Las versiones en inglés y portugués llevan la misma etiqueta: se purgan juntas.
      ...(['movie', 'tv'] as const).flatMap(tipo => [`/${tipo}/:id(\\d+)`, `/en/${tipo}/:id(\\d+)`, `/pt/${tipo}/:id(\\d+)`].map(source => ({
        source,
        headers: [{ key: 'Vercel-Cache-Tag', value: `ficha-${tipo}-:id` }],
      }))),
    ]
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'image.tmdb.org',
        pathname: '/t/p/**',
      },
      {
        // Supabase Storage for user avatars
        protocol: 'https',
        hostname: '*.supabase.co',
      },
      {
        // Flag images
        protocol: 'https',
        hostname: 'flagcdn.com',
      },
    ],
  },
};

const withMDX = createMDX({ extension: /\.mdx?$/ })

export default withMDX(withPWA({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  workboxOptions: {
    importScripts: ['/custom-sw.js'] as any,
    runtimeCaching: [
      {
        urlPattern: /^https:\/\/image\.tmdb\.org\/t\/p\/.*/i,
        handler: 'StaleWhileRevalidate',
        options: {
          cacheName: 'tmdb-images',
          expiration: {
            maxEntries: 200,
            maxAgeSeconds: 60 * 60 * 24 * 30,
          },
        },
      },
      {
        urlPattern: /^https:\/\/.+/,
        handler: 'NetworkFirst',
        options: {
          cacheName: 'pages-cache',
          networkTimeoutSeconds: 10,
          expiration: {
            maxEntries: 50,
            maxAgeSeconds: 60 * 60 * 24,
          },
        },
      },
    ],
  },
})(nextConfig))
