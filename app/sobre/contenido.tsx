import type { Metadata } from 'next'
import Link from '@/components/Enlace'
import { alternativasDe, conIdioma, tr, type Idioma } from '@/lib/idioma'

export function metadataSobre(idioma: Idioma): Metadata {
  const title = tr(idioma, 'Sobre Glynbox — La comunidad de cine y series en español', 'Sobre o Glynbox — A comunidade de filmes e séries', 'About Glynbox — The Movie and TV Community')
  const description = tr(
    idioma,
    'Conocé Glynbox, la comunidad de cine y series más activa de habla hispana. Descubrí quiénes somos, para qué sirve y cómo se financia.',
    'Conheça o Glynbox, a comunidade de filmes e séries mais ativa em língua espanhola, agora também em português. Descubra quem somos, para que serve e como se financia.',
    "Meet Glynbox, the most active movie and TV community in the Spanish-speaking world, now in English too. Find out who we are, what it's for, and how it's funded.",
  )
  const url = `https://www.glynbox.com${conIdioma(idioma, '/sobre')}`
  return {
    title,
    description,
    alternates: { canonical: url, languages: alternativasDe('/sobre') },
  }
}

export default function ContenidoSobre({ idioma }: { idioma: Idioma }) {
  return (
    <div className="min-h-screen bg-[#0A0A0F] text-white">
      <div className="max-w-3xl mx-auto px-4 py-16">

        <h1 className="text-4xl font-bold mb-2 text-white">{tr(idioma, 'Sobre Glynbox', 'Sobre o Glynbox', 'About Glynbox')}</h1>
        <p className="text-[#A0A0B0] mb-12">{tr(idioma, 'El proyecto, el equipo y la comunidad', 'O projeto, a equipe e a comunidade', 'The project, the team, and the community')}</p>

        <div className="space-y-12">

          {/* 1. Qué es */}
          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">{tr(idioma, '¿Qué es Glynbox?', 'O que é o Glynbox?', 'What is Glynbox?')}</h2>
            <p className="text-zinc-300 leading-relaxed mb-4">
              {tr(idioma, 'Glynbox es una plataforma para amantes del cine y las series de habla hispana. Un lugar donde podés registrar todo lo que mirás, descubrir qué ver después, leer y escribir reseñas, y seguir a otros cinéfilos con gustos similares.', 'O Glynbox é uma plataforma para quem ama filmes e séries, criada para o público de língua espanhola e agora também em português. Um lugar onde você pode registrar tudo o que assiste, descobrir o que ver depois, ler e escrever resenhas e seguir outros cinéfilos com gostos parecidos.', "Glynbox is a platform for movie and TV lovers, created for Spanish speakers and now available in English too. It's a place to log everything you watch, find what to watch next, read and write reviews, and follow other movie lovers with similar taste.")}
            </p>
            <p className="text-zinc-300 leading-relaxed mb-4">
              {tr(idioma, 'La inspiración viene de', 'A inspiração vem do', 'It was inspired by')} <span className="text-white font-medium">Letterboxd</span>{tr(idioma, ', la plataforma de referencia mundial para cinéfilos, pero con foco en lo que les falta a los hispanohablantes: interfaz en español, disponibilidad de streaming por país (Netflix AR, Disney+ MX, etc.), guías editoriales curadas en español y una comunidad que habla tu idioma.', ', a plataforma de referência mundial para cinéfilos, mas com foco no que falta à América Latina: interface no seu idioma, disponibilidade de streaming por país (Netflix BR, Disney+ MX etc.), guias editoriais com curadoria e uma comunidade próxima da sua cultura.', ", the world's go-to platform for movie lovers, but focused on what Latin America was missing: an interface in your language, streaming availability by country (Netflix US, Disney+ MX, etc.), curated editorial guides, and a close-knit community.")}
            </p>
            <p className="text-zinc-300 leading-relaxed">
              {tr(idioma, 'Los datos de películas y series provienen de', 'Os dados de filmes e séries vêm do', 'Movie and TV data comes from')}{' '}
              <span className="text-white font-medium">The Movie Database (TMDB)</span>{tr(idioma, ', enriquecidos con guías editoriales propias, reseñas de usuarios y recomendaciones personalizadas.', ', enriquecidos com guias editoriais próprios, resenhas de usuários e recomendações personalizadas.', ', enriched with our own editorial guides, user reviews, and personalized recommendations.')}
            </p>
          </section>

          {/* 2. Para qué sirve */}
          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">{tr(idioma, '¿Para qué sirve?', 'Para que serve?', 'What is it for?')}</h2>
            <p className="text-zinc-300 leading-relaxed mb-4">
              {tr(idioma, 'Glynbox tiene herramientas para cada momento de tu experiencia como espectador:', 'O Glynbox tem ferramentas para cada momento da sua experiência como espectador:', 'Glynbox has tools for every moment of your viewing experience:')}
            </p>
            <ul className="space-y-3 text-zinc-300">
              {[
                { title: tr(idioma, 'Llevar un registro', 'Manter um registro', 'Keep a log'), desc: tr(idioma, 'Marcá lo que viste, ponele una nota de 1 a 5 estrellas y escribí una reseña. Tu historial, siempre disponible.', 'Marque o que você viu, dê uma nota de 1 a 5 estrelas e escreva uma resenha. Seu histórico, sempre disponível.', "Mark what you've watched, rate it from 1 to 5 stars, and write a review. Your history, always at hand.") },
                { title: tr(idioma, 'Crear listas', 'Criar listas', 'Create lists'), desc: tr(idioma, 'Armá tu Top 10, tu lista de pendientes, las que querés ver con amigos. Podés hacer listas públicas o privadas.', 'Monte seu Top 10, sua lista de pendentes, os que você quer ver com os amigos. Dá para fazer listas públicas ou privadas.', 'Build your Top 10, your backlog, or the ones you want to watch with friends. Lists can be public or private.') },
                { title: tr(idioma, 'Seguir a otros cinéfilos', 'Seguir outros cinéfilos', 'Follow other movie lovers'), desc: tr(idioma, 'Seguí a usuarios con gustos similares y descubrí lo que están mirando. La comunidad es el mejor algoritmo de recomendación.', 'Siga usuários com gostos parecidos e descubra o que eles estão assistindo. A comunidade é o melhor algoritmo de recomendação.', "Follow people with similar taste and see what they're watching. The community is the best recommendation algorithm.") },
                { title: tr(idioma, 'Saber dónde está disponible', 'Saber onde está disponível', 'Find out where to watch'), desc: tr(idioma, 'Cada película y serie muestra en qué plataformas de streaming está disponible en tu país: Argentina, México, España y más.', 'Cada filme e série mostra em quais plataformas de streaming está disponível no seu país: Brasil, Argentina, México, Espanha e mais.', 'Every movie and show page tells you which streaming services have it in your country: the United States, Argentina, Mexico, Spain, and more.') },
                { title: tr(idioma, 'Recibir recomendaciones', 'Receber recomendações', 'Get recommendations'), desc: tr(idioma, '"¿Qué veo hoy?" te pregunta con quién vas a ver algo y qué tenés ganas (reírte, tensión, emocionarte, algo liviano), y te recomienda una de tus plataformas, parecida a lo que ya te gustó.', '"O que ver hoje" pergunta com quem você vai assistir e do que está a fim (rir, tensão, se emocionar, algo leve) e recomenda um título das suas plataformas, parecido com o que você já curtiu.', "\"What should I watch today?\" asks who you're watching with and what you're in the mood for (a laugh, some tension, a good cry, something light), and recommends something on your services that's similar to what you already liked.") },
                { title: tr(idioma, 'Leer guías curadas', 'Ler guias com curadoria', 'Read curated guides'), desc: tr(idioma, 'Guías editoriales sobre Studio Ghibli, cine coreano, el MCU, HBO, viajes en el tiempo y mucho más. Contenido editado por humanos, no por algoritmos.', 'Guias editoriais sobre Studio Ghibli, cinema coreano, o MCU, HBO, viagens no tempo e muito mais. Conteúdo editado por humanos, não por algoritmos.', 'Editorial guides on Studio Ghibli, Korean cinema, the MCU, HBO, time travel, and much more. Content edited by humans, not algorithms.') },
              ].map(item => (
                <li key={item.title} className="flex gap-3">
                  <span className="text-[#FFFD02] mt-0.5 shrink-0">→</span>
                  <span>
                    <span className="text-white font-medium">{item.title}</span> — {item.desc}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* 3. Quién está detrás */}
          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">{tr(idioma, '¿Quién está detrás?', 'Quem está por trás?', "Who's behind it?")}</h2>
            <p className="text-zinc-300 leading-relaxed mb-4">
              {tr(idioma, 'Glynbox es un proyecto creado por', 'O Glynbox é um projeto criado por', 'Glynbox is a project created by')}{' '}
              <span className="text-white font-medium">Fer (@ferlageok)</span>{tr(idioma, ', creador de contenido sobre cine y series con presencia en TikTok, Instagram y YouTube, enfocado en recomendaciones y análisis para la audiencia hispanohablante.', ', criador de conteúdo sobre filmes e séries com presença no TikTok, Instagram e YouTube, focado em recomendações e análises para o público de língua espanhola.', ', a creator who makes movie and TV content on TikTok, Instagram, and YouTube, focused on recommendations and analysis for Spanish-speaking audiences.')}
            </p>
            <p className="text-zinc-300 leading-relaxed mb-4">
              {tr(idioma, 'El proyecto nació de una necesidad personal: querer algo parecido a Letterboxd pero en español, con las plataformas de streaming correctas para la región y con una comunidad que comparta el mismo idioma y referentes culturales.', 'O projeto nasceu de uma necessidade pessoal: querer algo parecido com o Letterboxd, mas em espanhol, com as plataformas de streaming certas para a região e com uma comunidade que compartilhasse o mesmo idioma e as mesmas referências culturais.', 'The project grew out of a personal need: something like Letterboxd but in Spanish, with the right streaming services for the region and a community that shares the same language and cultural references.')}
            </p>
            <p className="text-zinc-300 leading-relaxed">
              {tr(idioma, 'Para consultas generales, colaboraciones o prensa, podés escribirnos a', 'Para dúvidas gerais, parcerias ou imprensa, escreva para', 'For general inquiries, partnerships, or press, write to us at')}{' '}
              <a href="mailto:hola@glynbox.com" className="text-[#FFFD02] hover:text-[#FFF84D] transition-colors">
                hola@glynbox.com
              </a>.
            </p>
          </section>

          {/* 4. Cómo se financia */}
          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">{tr(idioma, '¿Cómo se financia?', 'Como se financia?', 'How is it funded?')}</h2>
            <p className="text-zinc-300 leading-relaxed mb-4">
              {tr(idioma, 'Glynbox es', 'O Glynbox é', 'Glynbox is')} <span className="text-white font-medium">{tr(idioma, 'completamente gratuito', 'totalmente gratuito', 'completely free')}</span> {tr(idioma, 'para los usuarios. No hay planes de pago, suscripciones ni funciones premium.', 'para os usuários. Não há planos pagos, assinaturas nem recursos premium.', 'for users. There are no paid plans, subscriptions, or premium features.')}
            </p>
            <p className="text-zinc-300 leading-relaxed mb-4">
              {tr(idioma, 'El proyecto se financia mediante dos fuentes:', 'O projeto se financia por meio de duas fontes:', 'The project is funded in two ways:')}
            </p>
            <ul className="space-y-3 text-zinc-300 mb-4">
              <li className="flex gap-3">
                <span className="text-[#FFFD02] mt-0.5 shrink-0">→</span>
                <span>
                  <span className="text-white font-medium">{tr(idioma, 'Publicidad', 'Publicidade', 'Advertising')}</span> {tr(idioma, '— mostramos anuncios a través de Google AdSense. Podés ver más detalles sobre cómo funciona en nuestra', '— exibimos anúncios por meio do Google AdSense. Veja mais detalhes sobre como funciona na nossa', '— we show ads through Google AdSense. You can read more about how it works in our')}{' '}
                  <Link href="/privacidad" className="text-[#FFFD02] hover:underline">{tr(idioma, 'política de privacidad', 'política de privacidade', 'privacy policy')}</Link>.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="text-[#FFFD02] mt-0.5 shrink-0">→</span>
                <span>
                  <span className="text-white font-medium">{tr(idioma, 'Patrocinios puntuales', 'Patrocínios pontuais', 'Occasional sponsorships')}</span> {tr(idioma, '— eventuales colaboraciones con marcas afines al mundo del cine y el entretenimiento, siempre identificados claramente como contenido patrocinado.', '— eventuais parcerias com marcas ligadas ao mundo do cinema e do entretenimento, sempre identificadas claramente como conteúdo patrocinado.', '— occasional partnerships with brands related to movies and entertainment, always clearly labeled as sponsored content.')}
                </span>
              </li>
            </ul>
            <p className="text-zinc-300 leading-relaxed">
              {tr(idioma, 'No vendemos tu información personal (nombre, email, historial) a terceros bajo ninguna circunstancia.', 'Não vendemos suas informações pessoais (nome, e-mail, histórico) a terceiros sob nenhuma circunstância.', 'We never sell your personal information (name, email, history) to third parties under any circumstances.')}
            </p>
          </section>

          {/* 5. Datos y privacidad */}
          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">{tr(idioma, 'Datos y privacidad', 'Dados e privacidade', 'Data and privacy')}</h2>
            <p className="text-zinc-300 leading-relaxed mb-4">
              {tr(idioma, 'Respetamos tu privacidad. Podés exportar todos tus datos o eliminar tu cuenta en cualquier momento desde', 'Respeitamos sua privacidade. Você pode exportar todos os seus dados ou excluir sua conta a qualquer momento em', 'We respect your privacy. You can export all your data or delete your account at any time from')} <Link href="/ajustes" className="text-[#FFFD02] hover:underline">Ajustes</Link>.
            </p>
            <p className="text-zinc-300 leading-relaxed">
              {tr(idioma, 'Para el detalle completo de qué datos recopilamos y cómo los usamos, leé nuestra', 'Para saber em detalhe quais dados coletamos e como os usamos, leia nossa', 'For full details on what data we collect and how we use it, read our')}{' '}
              <Link href="/privacidad" className="text-[#FFFD02] hover:underline">{tr(idioma, 'Política de Privacidad', 'Política de Privacidade', 'Privacy Policy')}</Link>.
            </p>
          </section>

          {/* 6. Comunidad */}
          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">{tr(idioma, 'La comunidad', 'A comunidade', 'The community')}</h2>
            <p className="text-zinc-300 leading-relaxed mb-4">
              {tr(idioma, 'Glynbox no es solo una app de registro: es una comunidad. Y como toda comunidad, tiene lineamientos básicos:', 'O Glynbox não é só um app de registro: é uma comunidade. E, como toda comunidade, tem diretrizes básicas:', "Glynbox isn't just a tracking app: it's a community. And like any community, it has some basic guidelines:")}
            </p>
            <ul className="space-y-3 text-zinc-300 mb-4">
              {[
                tr(idioma, 'Respeto hacia otros usuarios, sin importar gustos ni opiniones.', 'Respeito aos outros usuários, independentemente de gostos e opiniões.', 'Respect other users, whatever their tastes or opinions.'),
                tr(idioma, 'Sin spoilers sin advertencia previa. Usá la etiqueta de spoiler cuando corresponda.', 'Nada de spoilers sem aviso. Use a marca de spoiler quando for o caso.', 'No spoilers without a warning. Use the spoiler tag when needed.'),
                tr(idioma, 'Sin spam, publicidad ni contenido repetitivo masivo.', 'Nada de spam, publicidade ou conteúdo repetitivo em massa.', 'No spam, advertising, or mass repetitive content.'),
                tr(idioma, 'Reseñas honestas: está bien no haberla visto completa, está mal calificar lo que no viste.', 'Resenhas honestas: tudo bem não ter visto até o fim, mas não vale dar nota ao que você não viu.', "Honest reviews: it's fine if you didn't finish it, but don't rate what you haven't watched."),
              ].map(item => (
                <li key={item} className="flex gap-3">
                  <span className="text-[#FFFD02] mt-0.5 shrink-0">→</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="text-zinc-300 leading-relaxed">
              {tr(idioma, 'Si encontrás contenido que incumple estas normas, podés reportarlo usando el menú', 'Se você encontrar conteúdo que descumpra estas normas, pode denunciá-lo pelo menu', 'If you come across content that breaks these rules, you can report it using the')}{' '}
              <span className="text-white font-medium">"..."</span> {tr(idioma, 'de cualquier reseña o comentario. Revisamos todos los reportes.', 'de qualquer resenha ou comentário. Analisamos todas as denúncias.', 'menu on any review or comment. We look into every report.')}
            </p>
          </section>

          {/* 7. Contacto */}
          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">{tr(idioma, 'Contacto', 'Contato', 'Contact')}</h2>
            <ul className="space-y-3 text-zinc-300">
              {[
                { label: tr(idioma, 'Consultas generales y prensa', 'Dúvidas gerais e imprensa', 'General inquiries and press'), value: 'hola@glynbox.com', href: 'mailto:hola@glynbox.com' },
                { label: tr(idioma, 'Soporte técnico', 'Suporte técnico', 'Technical support'), value: tr(idioma, 'Centro de ayuda', 'Central de ajuda', 'Help center'), href: '/soporte' },
                { label: tr(idioma, 'Privacidad y datos', 'Privacidade e dados', 'Privacy and data'), value: tr(idioma, 'Política de privacidad', 'Política de privacidade', 'Privacy Policy'), href: '/privacidad' },
                { label: tr(idioma, 'Términos de uso', 'Termos de uso', 'Terms of Service'), value: tr(idioma, 'Términos y condiciones', 'Termos e condições', 'Terms of Service'), href: '/terminos' },
              ].map(item => (
                <li key={item.label} className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                  <span className="text-white font-medium min-w-[220px]">{item.label}:</span>
                  <a
                    href={conIdioma(idioma, item.href)}
                    className="text-[#FFFD02] hover:text-[#FFF84D] transition-colors"
                  >
                    {item.value}
                  </a>
                </li>
              ))}
            </ul>
          </section>

          {/* 8. Redes sociales */}
          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">{tr(idioma, 'Seguinos en redes', 'Siga a gente nas redes', 'Follow us')}</h2>
            <p className="text-zinc-300 leading-relaxed mb-6">
              {tr(idioma, 'Contenido sobre cine, series, recomendaciones y novedades de la plataforma.', 'Conteúdo sobre filmes, séries, recomendações e novidades da plataforma.', 'Movie and TV content, recommendations, and news about the platform.')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                {
                  label: 'TikTok',
                  handle: '@glynboxapp',
                  href: 'https://www.tiktok.com/@glynboxapp',
                  icon: (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.18 8.18 0 004.77 1.52V6.76a4.85 4.85 0 01-1-.07z" />
                    </svg>
                  ),
                },
                {
                  label: 'Instagram',
                  handle: '@glynbox.app',
                  href: 'https://www.instagram.com/glynbox.app',
                  icon: (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                      <circle cx="12" cy="12" r="4" />
                      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
                    </svg>
                  ),
                },
                {
                  label: 'X (Twitter)',
                  handle: '@glynboxapp',
                  href: 'https://x.com/glynboxapp',
                  icon: (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.748l7.73-8.835L1.254 2.25H8.08l4.261 5.635L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z" />
                    </svg>
                  ),
                },
              ].map(social => (
                <a
                  key={social.href}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={tr(idioma, `Glynbox en ${social.label}`, `Glynbox no ${social.label}`, `Glynbox on ${social.label}`)}
                  className="group flex items-center gap-4 bg-[#13131A] border border-[#2A2A3A] hover:border-[#FFFD02]/40 rounded-xl px-5 py-4 transition-all"
                >
                  <span className="text-[#A0A0B0] group-hover:text-[#FFFD02] transition-colors shrink-0">
                    {social.icon}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-white">{social.label}</p>
                    <p className="text-xs text-[#A0A0B0] group-hover:text-[#FFFD02]/70 transition-colors">{social.handle}</p>
                  </div>
                </a>
              ))}
            </div>
          </section>

        </div>
      </div>

      <footer className="border-t border-[#2A2A3A] mt-16">
        <div className="max-w-3xl mx-auto px-4 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[#A0A0B0] text-sm">
          <span>© {new Date().getFullYear()} Glynbox. {tr(idioma, 'Todos los derechos reservados.', 'Todos os direitos reservados.', 'All rights reserved.')}</span>
          <div className="flex gap-6">
            <Link href="/privacidad" className="hover:text-zinc-300 transition-colors">{tr(idioma, 'Privacidad', 'Privacidade', 'Privacy')}</Link>
            <Link href="/terminos" className="hover:text-zinc-300 transition-colors">{tr(idioma, 'Términos', 'Termos', 'Terms')}</Link>
            <Link href="/soporte" className="hover:text-zinc-300 transition-colors">{tr(idioma, 'Soporte', 'Suporte', 'Support')}</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
