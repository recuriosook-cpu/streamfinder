import type { Metadata } from 'next'
import Link from '@/components/Enlace'
import { alternativasDe, conIdioma, tr, type Idioma } from '@/lib/idioma'

/**
 * Contacto. Antes el pie llevaba a un `mailto:` suelto; los revisores (AdSense,
 * las tiendas) buscan una página de contacto propia. Los mails son los mismos
 * que usan `/sobre` (hola@) y `/soporte` (soporte@).
 */

export function metadataContacto(idioma: Idioma): Metadata {
  const title = tr(idioma, 'Contacto — Glynbox', 'Contato — Glynbox', 'Contact — Glynbox')
  const description = tr(
    idioma,
    'Cómo comunicarte con Glynbox: consultas generales, prensa y colaboraciones, soporte de la app y la web, privacidad y publicidad.',
    'Como falar com o Glynbox: dúvidas gerais, imprensa e parcerias, suporte do app e do site, privacidade e publicidade.',
    'How to reach Glynbox: general inquiries, press and partnerships, app and website support, privacy, and advertising.',
  )
  const url = `https://www.glynbox.com${conIdioma(idioma, '/contacto')}`
  return {
    title,
    description,
    alternates: { canonical: url, languages: alternativasDe('/contacto') },
  }
}

const canales = (idioma: Idioma) => [
  {
    titulo: tr(idioma, 'Consultas generales, prensa y colaboraciones', 'Dúvidas gerais, imprensa e parcerias', 'General inquiries, press, and partnerships'),
    mail: 'hola@glynbox.com',
    texto: tr(idioma, 'Para propuestas, entrevistas, alianzas con creadores o cualquier consulta sobre el proyecto.', 'Para propostas, entrevistas, parcerias com criadores ou qualquer dúvida sobre o projeto.', 'For proposals, interviews, creator partnerships, or any question about the project.'),
  },
  {
    titulo: tr(idioma, 'Soporte de la app y la web', 'Suporte do app e do site', 'App and website support'),
    mail: 'soporte@glynbox.com',
    texto: tr(idioma, 'Errores, problemas para entrar a tu cuenta, pedidos de eliminación de cuenta o de tus datos.', 'Erros, problemas para entrar na sua conta, pedidos de exclusão da conta ou dos seus dados.', 'Bugs, trouble signing in, and requests to delete your account or your data.'),
  },
]

const ENLACE = 'text-[#FFFD02] hover:text-[#FFF84D] transition-colors'

export default function ContenidoContacto({ idioma }: { idioma: Idioma }) {
  return (
    <div className="min-h-screen bg-[#0A0A0F] text-white">
      <div className="max-w-3xl mx-auto px-4 py-16">
        <h1 className="text-4xl font-bold mb-2 text-white">{tr(idioma, 'Contacto', 'Contato', 'Contact')}</h1>
        <p className="text-[#A0A0B0] mb-12">{tr(idioma, 'Respondemos en general dentro de las 48 horas hábiles.', 'Em geral, respondemos em até 48 horas úteis.', 'We usually reply within 2 business days.')}</p>

        <div className="space-y-10">
          {canales(idioma).map(c => (
            <section key={c.mail}>
              <h2 className="text-xl font-semibold text-[#FFFD02] mb-3">{c.titulo}</h2>
              <p className="text-zinc-300 leading-relaxed mb-2">{c.texto}</p>
              <a href={`mailto:${c.mail}`} className={`${ENLACE} font-medium`}>{c.mail}</a>
            </section>
          ))}

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-3">{tr(idioma, 'Publicidad y marcas', 'Publicidade e marcas', 'Advertising and brands')}</h2>
            <p className="text-zinc-300 leading-relaxed">
              {tr(idioma, 'Si querés anunciar en Glynbox, en', 'Se você quer anunciar no Glynbox, em', "If you'd like to advertise on Glynbox, see")}{' '}
              <Link href="/anunciantes" className={ENLACE}>{tr(idioma, 'Anunciantes', 'Anunciantes', 'our advertising page')}</Link> {tr(idioma, 'están los formatos y cómo escribirnos.', 'estão os formatos e como falar com a gente.', 'for the formats and how to reach us.')}
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-3">{tr(idioma, 'Privacidad', 'Privacidade', 'Privacy')}</h2>
            <p className="text-zinc-300 leading-relaxed">
              {tr(idioma, 'Qué datos guardamos y cómo ejercer tus derechos está en la', 'Quais dados guardamos e como exercer seus direitos está na', 'What data we store and how to exercise your rights is explained in our')}{' '}
              <Link href="/privacidad" className={ENLACE}>{tr(idioma, 'Política de privacidad', 'Política de privacidade', 'Privacy Policy')}</Link>{tr(idioma, '. Las reglas de uso del sitio y la app, en los', '. As regras de uso do site e do app, nos', '. The rules for using the site and the app are in our')} <Link href="/terminos" className={ENLACE}>{tr(idioma, 'Términos y condiciones', 'Termos e condições', 'Terms of Service')}</Link>.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-3">{tr(idioma, 'Redes', 'Redes sociais', 'Social media')}</h2>
            <ul className="space-y-2 text-zinc-300">
              <li>Instagram: <a href="https://www.instagram.com/glynbox.app" target="_blank" rel="noopener noreferrer" className={ENLACE}>@glynbox.app</a></li>
              <li>X: <a href="https://x.com/glynboxapp" target="_blank" rel="noopener noreferrer" className={ENLACE}>@glynboxapp</a></li>
              <li>TikTok: <a href="https://www.tiktok.com/@glynboxapp" target="_blank" rel="noopener noreferrer" className={ENLACE}>@glynboxapp</a></li>
            </ul>
          </section>

          <p className="text-sm text-zinc-500">
            {tr(idioma, 'Glynbox es un proyecto de Fer Lage (', 'O Glynbox é um projeto do Fer Lage (', 'Glynbox is a project by Fer Lage (')}<a href="https://www.instagram.com/ferlageok" target="_blank" rel="noopener noreferrer" className={ENLACE}>@ferlageok</a>{tr(idioma, '). Más sobre el proyecto en', '). Mais sobre o projeto em', '). More about the project on')} <Link href="/sobre" className={ENLACE}>{tr(idioma, 'Sobre Glynbox', 'Sobre o Glynbox', 'About Glynbox')}</Link>.
          </p>
        </div>
      </div>
    </div>
  )
}
