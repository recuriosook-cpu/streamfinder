import Link from '@/components/Enlace'
import { Bookmark, ListVideo } from 'lucide-react'
import type { DatosGlynbox } from '@/lib/ficha-datos'
import { localeDe, tr, type Idioma } from '@/lib/idioma'

/**
 * Lo que la gente de Glynbox hace con el título: cuántos la tienen en "Ver
 * después" y en qué listas públicas aparece, con links a esas listas. Server
 * Component: va escrito en el HTML de la ficha, como las reseñas y la nota
 * (`ReviewsSection`, con datos del servidor). Es contenido que sólo tiene
 * Glynbox; ver `lib/ficha-indexable.ts`.
 *
 * Los números salen de `ficha_glynbox` (se recalcula cada 6 horas). Sin "Ver
 * después" ni listas no muestra nada.
 */
export default function LoDeGlynbox({ datos, idioma }: { datos: DatosGlynbox | null; idioma: Idioma }) {
  if (!datos || (datos.ver_despues <= 0 && datos.listas_total <= 0)) return null
  const en = idioma === 'en'
  const num = (n: number) => n.toLocaleString(localeDe(idioma))
  const otras = datos.listas_total - datos.listas.length

  return (
    <section className="mt-10" aria-labelledby="lo-de-glynbox">
      <h2 id="lo-de-glynbox" className="text-xl font-bold mb-4">{tr(idioma, 'En Glynbox', 'No Glynbox', 'On Glynbox')}</h2>
      <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4 space-y-4">
        {datos.ver_despues > 0 && (
          <p className="flex items-center gap-2 text-sm text-zinc-300">
            <Bookmark size={16} className="text-[#FFFD02] shrink-0" />
            {en
              ? <span><strong className="text-white">{num(datos.ver_despues)}</strong> {datos.ver_despues === 1 ? 'person has' : 'people have'} it on their Watchlist</span>
              : idioma === 'pt'
              ? <span><strong className="text-white">{num(datos.ver_despues)}</strong> {datos.ver_despues === 1 ? 'pessoa salvou' : 'pessoas salvaram'} em &ldquo;Ver depois&rdquo;</span>
              : <span><strong className="text-white">{num(datos.ver_despues)}</strong> {datos.ver_despues === 1 ? 'persona la tiene' : 'personas la tienen'} en &ldquo;Ver después&rdquo;</span>}
          </p>
        )}
        {datos.listas_total > 0 && (
          <div>
            <p className="flex items-center gap-2 text-sm text-zinc-300 mb-2">
              <ListVideo size={16} className="text-[#FFFD02] shrink-0" />
              {en
                ? <span>In <strong className="text-white">{num(datos.listas_total)}</strong> {datos.listas_total === 1 ? 'list' : 'lists'} by Glynbox users</span>
                : idioma === 'pt'
                ? <span>Aparece em <strong className="text-white">{num(datos.listas_total)}</strong> {datos.listas_total === 1 ? 'lista' : 'listas'} de usuários do Glynbox</span>
                : <span>Aparece en <strong className="text-white">{num(datos.listas_total)}</strong> {datos.listas_total === 1 ? 'lista' : 'listas'} de usuarios de Glynbox</span>}
            </p>
            <ul className="space-y-1.5 pl-6">
              {datos.listas.map(l => (
                <li key={l.id} className="text-sm">
                  <Link href={`/listas/${l.id}`} className="text-white hover:text-[#FFFD02] transition-colors">{l.titulo}</Link>
                  <span className="text-[#A0A0B0]">
                    {' · '}
                    {en ? 'by ' : 'de '}
                    <Link href={`/usuario/${encodeURIComponent(l.usuario)}`} className="hover:text-white">@{l.usuario}</Link>
                    {' · '}
                    {en ? `${num(l.items)} title${l.items === 1 ? '' : 's'}` : `${num(l.items)} título${l.items === 1 ? '' : 's'}`}
                  </span>
                </li>
              ))}
              {otras > 0 && (
                <li className="text-xs text-zinc-500">{tr(idioma, `y ${num(otras)} más`, `e mais ${num(otras)}`, `and ${num(otras)} more`)}</li>
              )}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}
