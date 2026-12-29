import type { Metadata } from "next";
import { alternativasDe } from "@/lib/idioma";

/**
 * La política de privacidad en portugués. Es la traducción de
 * `app/privacidad/page.tsx`: cualquier cambio en una va también en la otra (y
 * en `app/en/privacy/page.tsx`).
 */
export const metadata: Metadata = {
  title: "Política de Privacidade — Glynbox",
  description: "Saiba como o Glynbox coleta, usa e protege seus dados pessoais.",
  alternates: {
    canonical: "https://www.glynbox.com/pt/privacidad",
    languages: alternativasDe("/privacidad"),
  },
};

export default function PrivacidadPagePt() {
  return (
    <div className="min-h-screen bg-[#0A0A0F] text-white">
      <div className="max-w-3xl mx-auto px-4 py-16">
        <h1 className="text-4xl font-bold mb-2 text-white">Política de Privacidade</h1>
        <p className="text-[#A0A0B0] mb-12">Última atualização: outubro de 2026</p>

        <div className="space-y-12">
          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              1. Quais dados coletamos
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              Quando você usa o Glynbox, podemos coletar os seguintes dados pessoais:
            </p>
            <ul className="list-disc list-inside space-y-2 text-zinc-300">
              <li>
                <span className="text-white font-medium">E-mail</span> — para criar e gerenciar sua conta.
              </li>
              <li>
                <span className="text-white font-medium">Nome e foto de perfil</span> — fornecidos diretamente por você ou pelo seu provedor de autenticação.
              </li>
              <li>
                <span className="text-white font-medium">Histórico de visualização</span> — filmes e séries que você marca como vistos, na sua lista ou favoritos.
              </li>
              <li>
                <span className="text-white font-medium">Resenhas e notas</span> — o conteúdo que você publica sobre filmes e séries.
              </li>
              <li>
                <span className="text-white font-medium">Interações sociais</span> — seguidores, pessoas que você segue e atividade pública dentro da plataforma.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              2. Como usamos os dados
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              Usamos as informações coletadas para as seguintes finalidades:
            </p>
            <ul className="list-disc list-inside space-y-2 text-zinc-300">
              <li>Personalizar suas recomendações de filmes e séries de acordo com o seu histórico.</li>
              <li>Mostrar sua atividade social aos usuários que seguem você.</li>
              <li>Manter sua sessão ativa e suas preferências salvas.</li>
              <li>Enviar notificações relacionadas à atividade da sua conta (se você ativá-las).</li>
              <li>Melhorar o funcionamento e a experiência geral da plataforma.</li>
            </ul>
            <p className="text-[#A0A0B0] mt-4 text-sm">
              Não vendemos seus dados pessoais (nome, e-mail, histórico) a terceiros. A publicidade que exibimos funciona por meio de cookies do Google AdSense no site e do Google AdMob no aplicativo móvel, descritos nas seções 5 e 6.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              3. Dados de terceiros
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              O Glynbox oferece a opção de entrar por meio de provedores externos de autenticação:
            </p>
            <ul className="list-disc list-inside space-y-2 text-zinc-300">
              <li>
                <span className="text-white font-medium">Google</span> — ao se autenticar com o Google, recebemos seu nome, e-mail e foto de perfil pública.
              </li>
              <li>
                <span className="text-white font-medium">Facebook</span> — ao se autenticar com o Facebook, recebemos seu nome, e-mail e foto de perfil pública.
              </li>
              <li>
                <span className="text-white font-medium">Apple</span> — ao usar Iniciar sessão com a Apple, recebemos um identificador da sua conta Apple, seu e-mail (ou um endereço de encaminhamento da Apple, se você optar por ocultá-lo) e seu nome, que a Apple compartilha somente na primeira vez. Se você excluir sua conta do Glynbox, também revogamos o acesso que você deu ao Glynbox pela sua conta Apple.
              </li>
            </ul>
            <p className="text-zinc-300 leading-relaxed mt-3">
              Esses dados também são regidos pelas políticas de privacidade do Google, do Facebook e da Apple, respectivamente. O Glynbox armazena somente as informações mínimas necessárias para identificar você dentro da plataforma.
            </p>
            <p className="text-zinc-300 leading-relaxed mt-3">
              As informações sobre filmes e séries são obtidas do{" "}
              <span className="text-white font-medium">The Movie Database (TMDB)</span>. O Glynbox não coleta dados pessoais por meio do TMDB.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              4. Cookies e armazenamento local
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              O Glynbox usa cookies e armazenamento local do navegador para:
            </p>
            <ul className="list-disc list-inside space-y-2 text-zinc-300">
              <li>
                <span className="text-white font-medium">Sessão</span> — manter você conectado com segurança entre as visitas.
              </li>
              <li>
                <span className="text-white font-medium">Preferências de país</span> — lembrar o país que você selecionou para filtrar as plataformas de streaming disponíveis na sua região.
              </li>
              <li>
                <span className="text-white font-medium">Preferências de interface</span> — configurações pessoais de visualização, como o idioma do app.
              </li>
            </ul>
            <p className="text-zinc-300 leading-relaxed mt-3">
              Você pode excluir os cookies nas configurações do seu navegador a qualquer momento, embora isso possa afetar o funcionamento de alguns recursos da plataforma.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              5. Publicidade e cookies de terceiros
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              O Glynbox usa o <span className="text-white font-medium">Google AdSense</span> para exibir publicidade. O Google e seus parceiros podem usar cookies para veicular anúncios com base nas suas visitas anteriores a este site e a outros sites na internet.
            </p>
            <p className="text-zinc-300 leading-relaxed mb-3">
              O uso de cookies de publicidade permite que o Google e seus parceiros exibam anúncios relevantes para nossos usuários. Você pode desativar a publicidade personalizada a qualquer momento nas{" "}
              <a
                href="https://www.google.com/settings/ads"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#FFFD02] hover:text-[#FFF84D] transition-colors"
              >
                Configurações de anúncios do Google
              </a>.
            </p>
            <p className="text-zinc-300 leading-relaxed mb-3">
              Para mais informações sobre como o Google usa os dados em sua rede de publicidade:
            </p>
            <ul className="list-disc list-inside space-y-2 text-zinc-300 mb-3">
              <li>
                <a
                  href="https://policies.google.com/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#FFFD02] hover:text-[#FFF84D] transition-colors"
                >
                  Política de privacidade do Google
                </a>
              </li>
              <li>
                <a
                  href="https://policies.google.com/technologies/cookies"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#FFFD02] hover:text-[#FFF84D] transition-colors"
                >
                  Como o Google usa cookies
                </a>
              </li>
            </ul>
            <p className="text-[#A0A0B0] text-sm">
              O Glynbox não vende seus dados pessoais (nome, e-mail, histórico de visualização) a terceiros. Os cookies do AdSense são gerenciados diretamente pelo Google de acordo com suas próprias políticas.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              6. Publicidade no aplicativo móvel
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              O aplicativo móvel do Glynbox para Android e para iPhone (iOS) exibe publicidade. O provedor é o{" "}
              <span className="text-white font-medium">Google AdMob</span>, um serviço do Google.
            </p>
            <p className="text-zinc-300 leading-relaxed mb-3">
              Para exibir os anúncios, o Google pode usar:
            </p>
            <ul className="list-disc list-inside space-y-2 text-zinc-300">
              <li>
                <span className="text-white font-medium">O identificador de publicidade do dispositivo</span> — um código que o Android ou o iOS atribui ao seu celular e que você pode redefinir ou excluir quando quiser. No iPhone, é o identificador de publicidade da Apple (IDFA), e o Google só pode usá-lo se você autorizar no aviso de rastreamento da Apple (veja mais abaixo).
              </li>
              <li>
                <span className="text-white font-medium">Dados de uso do app</span> — por exemplo, quais anúncios foram exibidos para você, se você interagiu com eles e dados técnicos do dispositivo, como o modelo ou a versão do Android ou do iOS.
              </li>
              <li>
                <span className="text-white font-medium">Dados aproximados de localização</span> — derivados do seu endereço IP, para exibir anúncios adequados à sua região.
              </li>
            </ul>
            <p className="text-zinc-300 leading-relaxed mt-3 mb-3">
              O Glynbox não envia ao Google seu nome, seu e-mail nem seu histórico de visualização para fins publicitários. O tratamento dos dados que o Google coleta por meio do AdMob é regido por suas próprias políticas:
            </p>
            <ul className="list-disc list-inside space-y-2 text-zinc-300 mb-3">
              <li>
                <a
                  href="https://policies.google.com/technologies/ads"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#FFFD02] hover:text-[#FFF84D] transition-colors"
                >
                  Como o Google usa os dados para fins publicitários
                </a>
              </li>
              <li>
                <a
                  href="https://policies.google.com/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#FFFD02] hover:text-[#FFF84D] transition-colors"
                >
                  Política de privacidade do Google
                </a>
              </li>
            </ul>

            <h3 className="text-base font-semibold text-white mt-8 mb-3">
              Aviso de rastreamento no iPhone (App Tracking Transparency)
            </h3>
            <p className="text-zinc-300 leading-relaxed mb-3">
              No iPhone, na primeira vez que você abre o app, mostramos uma tela que explica para que serve o identificador de publicidade e, em seguida, o aviso da Apple que pergunta se você permite que o Glynbox rastreie sua atividade em apps e sites de outras empresas.
            </p>
            <p className="text-zinc-300 leading-relaxed mb-3">
              Se você não permitir, o Google não acessa seu identificador de publicidade: você vai continuar vendo anúncios, mas não personalizados. Você pode mudar sua decisão quando quiser em{" "}
              <span className="text-white font-medium">Ajustes do iPhone → Privacidade e Segurança → Rastreamento → Glynbox</span>.
              Essa decisão não afeta os demais recursos do Glynbox.
            </p>

            <h3 className="text-base font-semibold text-white mt-8 mb-3">
              Consentimento no Espaço Econômico Europeu e no Reino Unido
            </h3>
            <p className="text-zinc-300 leading-relaxed mb-3">
              Se você estiver no Espaço Econômico Europeu, na Suíça ou no Reino Unido, na primeira vez que abrir o app pediremos seu consentimento para o uso de dados para fins publicitários. Você pode mudar essa decisão quando quiser em{" "}
              <span className="text-white font-medium">Ajustes → Informações legais → Opções de privacidade de anúncios</span>,
              dentro do aplicativo.
            </p>
            <p className="text-zinc-300 leading-relaxed mb-3">
              Essa opção aparece somente para usuários do Espaço Econômico Europeu, da Suíça e do Reino Unido. Mudar seu consentimento não afeta os demais recursos do Glynbox.
            </p>

            <h3 className="text-base font-semibold text-white mt-8 mb-3">
              Como desativar a publicidade personalizada
            </h3>
            <p className="text-zinc-300 leading-relaxed mb-3">
              Em qualquer país, você pode pedir ao seu celular que seu identificador não seja usado para personalizar anúncios.
            </p>
            <p className="text-white font-medium mb-2">No iPhone</p>
            <ol className="list-decimal list-inside space-y-2 text-zinc-300 mb-4">
              <li>
                Abra os <span className="text-white font-medium">Ajustes</span> do iPhone.
              </li>
              <li>
                Entre em <span className="text-white font-medium">Privacidade e Segurança → Rastreamento</span>.
              </li>
              <li>
                Desative o <span className="text-white font-medium">Glynbox</span>, ou desative <span className="text-white font-medium">Permitir Solicitações de Rastreamento dos Apps</span> para todos os apps.
              </li>
            </ol>
            <p className="text-white font-medium mb-2">No Android</p>
            <ol className="list-decimal list-inside space-y-2 text-zinc-300">
              <li>
                Abra as <span className="text-white font-medium">Configurações</span> do seu celular.
              </li>
              <li>
                Entre em <span className="text-white font-medium">Google → Todos os serviços → Anúncios</span> (dependendo da versão do Android, pode aparecer como <span className="text-white font-medium">Privacidade → Anúncios</span>).
              </li>
              <li>
                Escolha <span className="text-white font-medium">Excluir ID de publicidade</span> ou <span className="text-white font-medium">Desativar a personalização de anúncios</span>.
              </li>
            </ol>
            <p className="text-zinc-300 leading-relaxed mt-3">
              Você vai continuar vendo publicidade no app, mas os anúncios deixam de se basear nos seus interesses. Nesse mesmo menu você também pode redefinir seu identificador para começar do zero.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              7. Direitos do usuário
            </h2>
            <p className="text-zinc-300 leading-relaxed mb-3">
              Como usuário do Glynbox, você tem os seguintes direitos sobre seus dados:
            </p>
            <ul className="list-disc list-inside space-y-2 text-zinc-300">
              <li>
                <span className="text-white font-medium">Acesso</span> — você pode consultar a qualquer momento, no seu perfil, os dados que temos sobre você.
              </li>
              <li>
                <span className="text-white font-medium">Retificação</span> — você pode atualizar seu nome, foto de perfil e outros dados nas configurações da sua conta.
              </li>
              <li>
                <span className="text-white font-medium">Exclusão</span> — você pode excluir sua conta e todos os dados associados pelo app ou pelo site (veja{" "}
                <a href="/pt/eliminar-cuenta" className="text-[#FFFD02] hover:text-[#FFF84D] transition-colors">Excluir conta</a>) ou entrando em contato conosco.
              </li>
              <li>
                <span className="text-white font-medium">Exportação</span> — você pode solicitar uma cópia dos seus dados (histórico, resenhas, listas) entrando em contato com a equipe de suporte.
              </li>
              <li>
                <span className="text-white font-medium">Oposição</span> — você pode se opor ao uso dos seus dados para personalização de recomendações ou atividade social.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFD02] mb-4">
              8. Contato
            </h2>
            <p className="text-zinc-300 leading-relaxed">
              Se você tiver dúvidas sobre esta política de privacidade, quiser exercer algum dos seus direitos ou precisar de suporte, entre em contato conosco em:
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
