import Link from '@/components/Enlace'
import { FIRMA, esUrlWeb, fechaCorta, fotoUrl, parrafos, rutaEtiqueta, type NoticiaDatos } from '@/lib/noticias'

/**
 * La noticia como se lee: la usan la página pública y la vista previa del
 * panel. `enlaces={false}` en el panel: tocar una etiqueta sacaría del editor
 * con cambios sin guardar.
 */
export default function ArticuloNoticia({ n, fecha, enlaces = true, acciones }: {
  n: Omit<NoticiaDatos, 'avisar'>; fecha: string | null; enlaces?: boolean; acciones?: React.ReactNode
}) {
  const chip = 'inline-block rounded-full border border-[#2A2A3A] bg-[#13131A] px-3 py-1.5 text-xs text-zinc-300'
  const fuente = n.fuenteNombre.trim() || (esUrlWeb(n.fuenteUrl) ? new URL(n.fuenteUrl).hostname.replace(/^www\./, '') : '')
  return (
    <article>
      <h1 className="text-3xl font-black leading-tight text-white sm:text-4xl">{n.titulo || 'Sin título'}</h1>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#A0A0B0]">
          {FIRMA} · {fecha ? <time dateTime={fecha}>{fechaCorta(fecha)}</time> : 'Sin fecha todavía'}
        </p>
        {acciones}
      </div>
      {n.foto && (
        <figure className="mt-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fotoUrl(n.foto)} alt={n.titulo} width={n.foto.ancho} height={n.foto.alto} fetchPriority="high"
            className="mx-auto h-auto max-h-[560px] w-auto max-w-full rounded-2xl" />
          {n.fotoCredito.trim() && <figcaption className="mt-2 text-xs text-[#A0A0B0]">Foto: {n.fotoCredito}</figcaption>}
        </figure>
      )}
      <div className="mt-8 space-y-5 text-[17px] leading-relaxed text-zinc-200">
        {parrafos(n.cuerpo).map((p, i) => <p key={i} className="whitespace-pre-line break-words">{p}</p>)}
      </div>
      {n.pregunta.trim() && (
        <p className="mt-8 break-words border-l-4 border-[#FFFD02] pl-4 text-xl font-bold leading-snug text-white">{n.pregunta}</p>
      )}
      {n.etiquetas.length > 0 && (
        <ul className="mt-8 flex flex-wrap gap-2">
          {n.etiquetas.map(e => (
            <li key={`${e.tipo}/${e.tmdbId}`}>
              {enlaces
                ? <Link href={rutaEtiqueta(e)} prefetch={false} className={`${chip} transition-colors hover:border-[#FFFD02]/60 hover:text-white`}>{e.nombre}</Link>
                : <span className={chip}>{e.nombre}</span>}
            </li>
          ))}
        </ul>
      )}
      {fuente && (
        <p className="mt-6 break-words text-xs text-[#A0A0B0]">
          Fuente: {esUrlWeb(n.fuenteUrl)
            ? <a href={n.fuenteUrl} target="_blank" rel="noopener" className="underline hover:text-white">{fuente}</a>
            : fuente}
        </p>
      )}
    </article>
  )
}
