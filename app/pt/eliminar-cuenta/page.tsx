import type { Metadata } from 'next'
import Link from '@/components/Enlace'
import { alternativasDe } from '@/lib/idioma'

/**
 * Cómo eliminar la cuenta, en portugués: la URL que pide Google Play para la
 * ficha en portugués. Es la traducción de `app/eliminar-cuenta/page.tsx`.
 */
export const metadata: Metadata = {
  title: 'Excluir conta - Glynbox',
  description: 'Instruções para excluir sua conta do Glynbox e todos os seus dados pessoais.',
  alternates: {
    canonical: 'https://www.glynbox.com/pt/eliminar-cuenta',
    languages: alternativasDe('/eliminar-cuenta'),
  },
}

export default function EliminarCuentaPagePt() {
  return (
    <div className="min-h-screen bg-[#0A0A0F] py-12 px-4">
      <div className="max-w-2xl mx-auto space-y-10">

        {/* Header */}
        <div>
          <Link href="/" className="text-[#FFFD02] text-sm hover:underline">← Voltar para o Glynbox</Link>
          <h1 className="text-3xl font-bold text-white mt-4">Excluir sua conta do Glynbox</h1>
          <p className="text-[#A0A0B0] mt-2 text-sm">
            Você pode excluir sua conta diretamente pelo app a qualquer momento.
          </p>
        </div>

        {/* Desde la app */}
        <section className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white">Pelo app</h2>
          <ol className="space-y-3 text-sm text-zinc-300">
            <li className="flex gap-3">
              <span className="w-6 h-6 rounded-full bg-[#FFFD02] text-black text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">1</span>
              <span>Abra o Glynbox e entre em <strong className="text-white">Ajustes</strong>.</span>
            </li>
            <li className="flex gap-3">
              <span className="w-6 h-6 rounded-full bg-[#FFFD02] text-black text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">2</span>
              <span>Role até <strong className="text-white">Zona de perigo</strong> e toque em <strong className="text-white">Excluir conta</strong>.</span>
            </li>
            <li className="flex gap-3">
              <span className="w-6 h-6 rounded-full bg-[#FFFD02] text-black text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">3</span>
              <span>Confirme duas vezes. A conta é excluída nesse momento.</span>
            </li>
          </ol>
        </section>

        {/* Cómo eliminar la cuenta */}
        <section className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white">Pelo site</h2>
          <ol className="space-y-3 text-sm text-zinc-300">
            <li className="flex gap-3">
              <span className="w-6 h-6 rounded-full bg-[#FFFD02] text-black text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">1</span>
              <span>Entre no <strong className="text-white">glynbox.com</strong> com a sua conta.</span>
            </li>
            <li className="flex gap-3">
              <span className="w-6 h-6 rounded-full bg-[#FFFD02] text-black text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">2</span>
              <span>Vá ao menu de <strong className="text-white">Ajustes</strong> clicando no ícone de engrenagem (⚙️) na barra de navegação.</span>
            </li>
            <li className="flex gap-3">
              <span className="w-6 h-6 rounded-full bg-[#FFFD02] text-black text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">3</span>
              <span>Role até a seção <strong className="text-white">Zona de perigo</strong> no final da página.</span>
            </li>
            <li className="flex gap-3">
              <span className="w-6 h-6 rounded-full bg-[#FFFD02] text-black text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">4</span>
              <span>Clique em <strong className="text-white">Excluir conta</strong>, digite <code className="font-mono bg-[#1C1C27] px-1.5 py-0.5 rounded text-[#FFFD02]">EXCLUIR</code> para confirmar e depois clique em <strong className="text-white">Excluir definitivamente</strong>.</span>
            </li>
          </ol>
          <div className="pt-2">
            <Link
              href="/ajustes"
              className="inline-block bg-[#FFFD02] hover:bg-[#E5EB00] text-black font-semibold text-sm px-4 py-2 rounded-lg transition-colors"
            >
              Ir para Ajustes →
            </Link>
          </div>
        </section>

        {/* Qué datos se eliminan */}
        <section className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-white">Quais dados são excluídos?</h2>
          <p className="text-sm text-[#A0A0B0]">Ao excluir sua conta, são apagados de forma permanente e irreversível:</p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm text-zinc-300">
            {[
              'Seu perfil e nome de usuário',
              'Todas as suas resenhas',
              'Seus comentários',
              'Suas listas personalizadas',
              'Seu histórico de filmes vistos',
              'Sua lista Ver depois',
              'Seus favoritos',
              'Suas notas',
              'Quem você segue e seus seguidores',
              'Sua foto de perfil',
              'Suas notificações',
              'Suas estatísticas compartilhadas',
            ].map(item => (
              <li key={item} className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        {/* Qué datos se conservan */}
        <section className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-white">Quais dados são mantidos?</h2>
          <p className="text-sm text-zinc-300">
            <strong className="text-white">Nenhum.</strong> O Glynbox exclui todos os seus dados imediatamente quando você confirma a exclusão da conta. Não mantemos nenhum dado pessoal depois que o processo é concluído.
          </p>
        </section>

        {/* Plazo */}
        <section className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-white">Prazo de exclusão</h2>
          <p className="text-sm text-zinc-300">
            A exclusão é <strong className="text-white">imediata</strong>. Depois de confirmada a ação, seus dados são excluídos dos nossos servidores nesse momento. Não existe um período de recuperação.
          </p>
        </section>

        {/* No podés iniciar sesión */}
        <section className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-white">Não consegue entrar?</h2>
          <p className="text-sm text-zinc-300">
            Se você perdeu o acesso à sua conta e precisa excluí-la mesmo assim, escreva para{' '}
            <a href="mailto:hola@glynbox.com" className="text-[#FFFD02] hover:underline">hola@glynbox.com</a>{' '}
            com o e-mail associado à sua conta. Vamos processar o pedido em um prazo de 48 horas.
          </p>
        </section>

      </div>
    </div>
  )
}
