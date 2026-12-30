import { FIRMA, NOMBRE_ETIQUETA, fechaLarga, fotoUrl, parrafos, type NoticiaDatos } from '@/lib/noticias'

/** Cómo se lee la noticia con lo escrito hasta ahora. El diseño final es el de la página pública (etapa 2). */
export function VistaPrevia({ n, fecha }: { n: NoticiaDatos; fecha: string | null }) {
  return (
    <article className="space-y-5 rounded-2xl border border-[#2A2A3A] bg-[#0A0A0F] p-5 sm:p-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold leading-tight text-white sm:text-3xl">{n.titulo || 'Sin título'}</h1>
        <p className="text-xs text-[#A0A0B0]">{FIRMA} · {fecha ? fechaLarga(fecha) : 'Sin fecha todavía'}</p>
      </header>
      {n.foto && (
        <figure className="space-y-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fotoUrl(n.foto)} alt="" className="max-h-[480px] w-full rounded-xl object-contain" />
          {n.fotoCredito.trim() && <figcaption className="text-[11px] text-[#A0A0B0]">{n.fotoCredito}</figcaption>}
        </figure>
      )}
      <div className="space-y-4 text-[15px] leading-relaxed text-zinc-200">
        {parrafos(n.cuerpo).map((p, i) => <p key={i} className="whitespace-pre-line break-words">{p}</p>)}
      </div>
      {n.pregunta.trim() && <p className="border-l-4 border-[#FFFD02] pl-4 text-lg font-semibold text-white">{n.pregunta}</p>}
      {n.etiquetas.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-xs text-zinc-300">
          {n.etiquetas.map(e => <li key={`${e.tipo}/${e.tmdbId}`} title={NOMBRE_ETIQUETA[e.tipo]} className="rounded-full border border-[#2A2A3A] px-3 py-1">{e.nombre}</li>)}
        </ul>
      )}
      {(n.fuenteNombre.trim() || n.fuenteUrl.trim()) && (
        <p className="break-words border-t border-[#2A2A3A] pt-4 text-xs text-[#A0A0B0]">Fuente: {n.fuenteNombre.trim() || n.fuenteUrl.trim()}</p>
      )}
    </article>
  )
}
