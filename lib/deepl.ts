// SERVER-ONLY — usa DEEPL_API_KEY.

/**
 * Traducción del castellano al inglés y al portugués de Brasil con la API de DeepL Free
 * (api-free.deepl.com, 500.000 caracteres por mes sin costo). La usan las
 * reseñas de @Ferlageok (`lib/traducir-resenas.ts`).
 *
 * Lo que tiene que salir igual que en el original:
 *   - Los saltos de línea: cada línea se traduce aparte y se vuelven a unir con
 *     los mismos separadores (DeepL, con etiquetas, trata el salto de línea
 *     como un espacio más).
 *   - Las etiquetas <b> e <i>: van como HTML (`tag_handling=html`). Todo otro
 *     `<`, `>` o `&` se escapa antes y se des-escapa al volver.
 *   - Las menciones (@usuario): marcadas `translate="no"`.
 *   - Los emojis: DeepL los deja como están.
 *   - Sin Markdown: los asteriscos que agrega DeepL a los títulos se sacan.
 */

const URL_DEEPL = 'https://api-free.deepl.com/v2/translate'

export class FaltaClaveDeepL extends Error {
  constructor() { super('Falta DEEPL_API_KEY'); this.name = 'FaltaClaveDeepL' }
}

const ETIQUETA = /<\/?(?:b|i)>/gi

/** Escapa todo menos <b>, </b>, <i>, </i>, y protege las menciones. */
function aHtml(linea: string): string {
  const partes: string[] = []
  let desde = 0
  for (const m of linea.matchAll(ETIQUETA)) {
    partes.push(escapar(linea.slice(desde, m.index)), m[0].toLowerCase())
    desde = m.index! + m[0].length
  }
  partes.push(escapar(linea.slice(desde)))
  return partes.join('').replace(/@(\w+)/g, '<span translate="no">@$1</span>')
}

function escapar(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Vuelta: saca las marcas de las menciones y des-escapa. */
function deHtml(html: string): string {
  return html
    .replace(/<span translate="no">(@\w+)<\/span>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}

/**
 * Traduce varios textos en un solo pedido (DeepL acepta hasta 50 por pedido).
 * Devuelve uno por texto, en el mismo orden. Los textos vacíos no se mandan.
 */
export async function traducir(textos: string[], a: 'EN-US' | 'PT-BR'): Promise<string[]> {
  const clave = process.env.DEEPL_API_KEY
  if (!clave) throw new FaltaClaveDeepL()

  // Cada texto, partido en líneas; se manda sólo lo que tiene letras.
  const separados = textos.map(t => t.split(/(\r\n|\r|\n)/))
  const aMandar: { t: number; i: number }[] = []
  separados.forEach((partes, t) => partes.forEach((p, i) => {
    if (i % 2 === 0 && p.trim()) aMandar.push({ t, i })
  }))

  for (let desde = 0; desde < aMandar.length; desde += 50) {
    const tanda = aMandar.slice(desde, desde + 50)
    const res = await fetch(URL_DEEPL, {
      method: 'POST',
      headers: { Authorization: `DeepL-Auth-Key ${clave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: tanda.map(({ t, i }) => aHtml(separados[t][i])),
        source_lang: 'ES',
        target_lang: a,
        tag_handling: 'html',
        preserve_formatting: true,
      }),
    })
    if (!res.ok) throw new Error(`DeepL ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const { translations } = (await res.json()) as { translations: { text: string }[] }
    if (translations.length !== tanda.length) throw new Error('DeepL devolvió otra cantidad de textos')
    tanda.forEach(({ t, i }, k) => {
      // Los espacios de las puntas, como estaban.
      const original = separados[t][i]
      const antes = original.match(/^\s*/)![0]
      const despues = original.match(/\s*$/)![0]
      // DeepL marca a veces los títulos de películas como Markdown
      // (`*Interstellar*`) y la reseña no lo interpreta: si el original no
      // tenía asteriscos, se sacan.
      let traducida = deHtml(translations[k].text).trim()
      if (!original.includes('*')) traducida = traducida.replace(/\*/g, '')
      separados[t][i] = antes + traducida + despues
    })
  }

  return separados.map(partes => partes.join(''))
}

/** Lo que se cobra de esos textos: cada carácter del original (las etiquetas no cuentan). */
export const caracteres = (textos: string[]): number => textos.reduce((n, t) => n + t.length, 0)

/** Cuántos caracteres se usaron este mes y cuántos da el plan. */
export async function usoDeepL(): Promise<{ usados: number; limite: number }> {
  const clave = process.env.DEEPL_API_KEY
  if (!clave) throw new FaltaClaveDeepL()
  const res = await fetch('https://api-free.deepl.com/v2/usage', {
    headers: { Authorization: `DeepL-Auth-Key ${clave}` },
  })
  if (!res.ok) throw new Error(`DeepL ${res.status}`)
  const j = (await res.json()) as { character_count: number; character_limit: number }
  return { usados: j.character_count, limite: j.character_limit }
}
