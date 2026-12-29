/**
 * "na Netflix", "no Prime Video": en portugués el nombre de la plataforma lleva
 * artículo, y "em Netflix" suena a traducción. Las que se dicen en femenino; el
 * resto va con "no", que es lo habitual.
 */
const FEMENINAS = /^(netflix|hbo|max\b|apple tv|crunchyroll|mubi|pluto tv|claro tv|movistar tv|sua plataforma)/i

export function enPlataformaPt(nombre: string): string {
  if (/^suas plataformas$/i.test(nombre)) return `nas ${nombre}`
  return `${FEMENINAS.test(nombre.trim()) ? 'na' : 'no'} ${nombre}`
}
