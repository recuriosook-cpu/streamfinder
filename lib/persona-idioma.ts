import { getPersonDetails } from '@/lib/tmdb'
import { oNoExiste } from '@/lib/ficha-id'
import { idiomaTmdb, type Idioma } from '@/lib/idioma'

/**
 * Lo que comparten las páginas de actor y de director (`app/actor/[id]/ficha.tsx`
 * y `app/director/[id]/ficha.tsx`) para salir en castellano o en portugués.
 */

/**
 * La persona según TMDB, o `null` si no existe (si TMDB falla, tira). En
 * portugués, sin biografía traducida va la de inglés, con `bioEnIngles`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function datosDePersona(id: number, idioma: Idioma): Promise<any> {
  const person = await oNoExiste(getPersonDetails(id, idiomaTmdb(idioma)))
  if (idioma !== 'pt' || !person?.name || person.biography?.trim()) return person
  try {
    const biography = (await getPersonDetails(id, 'en-US')).biography
    return { ...person, biography, bioEnIngles: !!biography?.trim() }
  } catch {
    return person
  }
}

/** "3 de noviembre de 1970" ("3 de novembro de 1970"). */
export function fechaDePersona(dateStr: string | null | undefined, idioma: Idioma): string {
  if (!dateStr) return ''
  const [year, month, day] = dateStr.split('-')
  const months = idioma === 'pt'
    ? ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
    : ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  return `${parseInt(day)} de ${months[parseInt(month) - 1]} de ${year}`
}
