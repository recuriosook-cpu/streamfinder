import type { Metadata } from "next";
import { alternativasDe } from "@/lib/idioma";

/**
 * Los términos y condiciones en portugués. Es la traducción de
 * `app/terminos/page.tsx`: cualquier cambio en una va también en la otra (y en
 * `app/en/terms/page.tsx`).
 */
export const metadata: Metadata = {
  title: "Termos e Condições — Glynbox",
  description: "Leia os termos e condições de uso do Glynbox.",
  alternates: {
    canonical: "https://www.glynbox.com/pt/terminos",
    languages: alternativasDe("/terminos"),
  },
};

export default function TerminosPagePt() {
  return (
    <div className="min-h-screen bg-[#0A0A0F] text-white">
      <div className="max-w-3xl mx-auto px-4 py-16">
        <h1 className="text-4xl font-bold mb-2 text-white">Termos e Condições</h1>
        <p className="text-[#A0A0B0] mb-12">Última atualização: outubro de 2026</p>

        <div className="space-y-12">
          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              1. Descrição do serviço
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              O Glynbox é uma plataforma web e um aplicativo móvel que permite aos usuários descobrir filmes e séries, consultar em quais serviços de streaming estão disponíveis de acordo com o seu país, manter um registro do que já viram, escrever resenhas e seguir a atividade de outros usuários.
            </p>
            <p className="text-zinc-300 leading-relaxed">
              As informações sobre conteúdo audiovisual são fornecidas pelo{" "}
              <span className="text-white font-medium">The Movie Database (TMDB)</span>. O Glynbox não é responsável pela precisão ou disponibilidade dessas informações, nem garante que um título esteja disponível em qualquer plataforma de streaming específica.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              2. Uso aceitável
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              Ao usar o Glynbox, você concorda em utilizar o serviço de forma responsável e respeitosa. É expressamente proibido:
            </p>
            <ul className="list-disc list-inside space-y-2 text-zinc-300">
              <li>Publicar conteúdo ofensivo, discriminatório, violento ou ilegal.</li>
              <li>Praticar spam, publicidade não autorizada ou comunicações em massa não solicitadas.</li>
              <li>Fazer-se passar por outras pessoas ou entidades.</li>
              <li>Tentar acessar sem autorização contas de outros usuários ou os sistemas do Glynbox.</li>
              <li>Usar ferramentas automatizadas (bots, scrapers) para extrair dados da plataforma.</li>
              <li>Publicar resenhas falsas, manipuladas ou coordenadas com fins maliciosos.</li>
            </ul>
            <p className="text-zinc-300 leading-relaxed mt-3">
              O Glynbox reserva-se o direito de suspender ou excluir contas que descumpram estas normas, sem aviso prévio.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              3. Propriedade intelectual
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              As informações sobre filmes, séries, pôsteres e outros metadados exibidos no Glynbox são provenientes do{" "}
              <span className="text-white font-medium">The Movie Database (TMDB)</span> e estão sujeitas às suas próprias condições de uso e direitos de propriedade intelectual.
            </p>
            <p className="text-zinc-300 leading-relaxed mb-3">
              O código-fonte, o design e os elementos visuais próprios do Glynbox são propriedade de seus criadores e não podem ser reproduzidos nem distribuídos sem autorização expressa.
            </p>
            <p className="text-zinc-300 leading-relaxed">
              As <span className="text-white font-medium">resenhas e notas</span> que você publica no Glynbox são de sua autoria. Ao publicá-las, você concede ao Glynbox uma licença não exclusiva para exibi-las dentro da plataforma. Você pode excluir suas resenhas a qualquer momento no seu perfil.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              4. Limitação de responsabilidade
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              O Glynbox é fornecido &quot;no estado em que se encontra&quot;, sem garantias de qualquer tipo, expressas ou implícitas. Em particular:
            </p>
            <ul className="list-disc list-inside space-y-2 text-zinc-300">
              <li>Não garantimos a disponibilidade ininterrupta do serviço.</li>
              <li>Não somos responsáveis pela exatidão das informações sobre disponibilidade em plataformas de streaming, já que ela pode mudar sem aviso prévio.</li>
              <li>Não nos responsabilizamos por perdas de dados causadas por falhas técnicas, embora tomemos medidas razoáveis para preveni-las.</li>
              <li>Não somos responsáveis pelo conteúdo publicado por usuários (resenhas, comentários), embora moderemos ativamente o conteúdo que descumpre estas normas.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              5. Modificações no serviço
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              O Glynbox reserva-se o direito de modificar, suspender ou descontinuar qualquer parte do serviço a qualquer momento, com ou sem aviso prévio.
            </p>
            <p className="text-zinc-300 leading-relaxed mb-3">
              Estes termos e condições podem ser atualizados periodicamente. Quando houver mudanças significativas, atualizaremos a data desta página. O uso continuado do serviço após a publicação das mudanças implica a aceitação dos novos termos.
            </p>
            <p className="text-zinc-300 leading-relaxed">
              Recomendamos que você revise esta página ocasionalmente para se manter em dia com as condições vigentes.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              6. Contato
            </h2>
            <p className="text-zinc-300 leading-relaxed">
              Se você tiver dúvidas sobre estes termos e condições ou sobre o uso do Glynbox, entre em contato conosco em:
            </p>
            <a
              href="mailto:contacto@glynbox.com"
              className="inline-block mt-3 text-[#FFFD02] hover:text-[#FFF84D] transition-colors font-medium"
            >
              contacto@glynbox.com
            </a>
          </section>
        </div>
      </div>

      <footer className="border-t border-[#2A2A3A] mt-16">
        <div className="max-w-3xl mx-auto px-4 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[#A0A0B0] text-sm">
          <span>© {new Date().getFullYear()} Glynbox. Todos os direitos reservados.</span>
          <div className="flex gap-6">
            <a href="/pt/privacidad" className="hover:text-zinc-300 transition-colors">
              Privacidade
            </a>
            <a href="/pt/terminos" className="hover:text-zinc-300 transition-colors">
              Termos
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
