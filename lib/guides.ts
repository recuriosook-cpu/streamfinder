import fs from 'fs'
import path from 'path'
import matter from 'gray-matter'
import type { Idioma } from '@/lib/idioma'

const GUIDES_DIR = path.join(process.cwd(), 'content', 'guides')
/** Las guías traducidas (`pt/` y `en/`): mismo nombre de archivo, mismo `slug` y mismas `movies`. */
const carpetaDe = (idioma: Idioma) => idioma === 'es' ? GUIDES_DIR : path.join(process.cwd(), 'content', 'guides', idioma)

export interface GuideMovie {
  tmdbId: number
  mediaType: 'movie' | 'tv'
}

export interface GuideFrontmatter {
  title:       string
  slug:        string
  description: string
  heroImage?:  string
  heroColor?:  string     // fallback gradient if no image
  publishedAt: string
  updatedAt:   string
  author:      string
  category:    string
  tags:        string[]
  movies:      GuideMovie[]
}

export interface GuideData extends GuideFrontmatter {
  content: string
}

/** La guía en el idioma pedido; si falta la traducción, la de castellano. */
function leer(file: string, idioma: Idioma): { frontmatter: GuideFrontmatter; content: string } {
  const traducida = path.join(carpetaDe(idioma), file)
  const ruta = idioma !== 'es' && fs.existsSync(traducida) ? traducida : path.join(GUIDES_DIR, file)
  const { data, content } = matter(fs.readFileSync(ruta, 'utf-8'))
  return { frontmatter: data as GuideFrontmatter, content }
}

/** Los .mdx de castellano: son la lista de guías en los tres idiomas (las carpetas `pt` y `en` quedan afuera). */
function archivos(): string[] {
  if (!fs.existsSync(GUIDES_DIR)) return []
  return fs.readdirSync(GUIDES_DIR).filter(f => f.endsWith('.mdx'))
}

export function getAllGuides(idioma: Idioma = 'es'): GuideFrontmatter[] {
  return archivos()
    .map(f => leer(f, idioma).frontmatter)
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
}

export function getGuideBySlug(slug: string, idioma: Idioma = 'es'): GuideData | null {
  for (const file of archivos()) {
    const { frontmatter, content } = leer(file, idioma)
    if (frontmatter.slug === slug) return { ...frontmatter, content }
  }
  return null
}

export function getAllGuideSlugs(): string[] {
  return getAllGuides().map(g => g.slug)
}
