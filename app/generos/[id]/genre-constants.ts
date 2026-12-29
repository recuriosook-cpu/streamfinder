import type { Idioma } from '@/lib/idioma'
import { GENEROS_EN } from '@/lib/generos-en'

export const GENRE_NAMES: Record<number, string> = {
  28: 'Acción', 12: 'Aventura', 16: 'Animación', 35: 'Comedia',
  80: 'Crimen', 99: 'Documental', 18: 'Drama', 10751: 'Familia',
  14: 'Fantasía', 36: 'Historia', 27: 'Terror', 10402: 'Musical',
  9648: 'Misterio', 10749: 'Romance', 878: 'Ciencia ficción',
  53: 'Thriller', 10752: 'Guerra', 37: 'Western',
  10759: 'Acción y Aventura', 10762: 'Infantil', 10765: 'Sci-Fi y Fantasía',
  10766: 'Telenovela', 10767: 'Talk Show', 10768: 'Guerra y Política',
}

/** Los mismos géneros en portugués (y los de TMDB que no tienen página, para las fichas). */
export const GENRE_NAMES_PT: Record<number, string> = {
  28: 'Ação', 12: 'Aventura', 16: 'Animação', 35: 'Comédia',
  80: 'Crime', 99: 'Documentário', 18: 'Drama', 10751: 'Família',
  14: 'Fantasia', 36: 'História', 27: 'Terror', 10402: 'Musical',
  9648: 'Mistério', 10749: 'Romance', 878: 'Ficção científica',
  10770: 'Filme para TV', 53: 'Suspense', 10752: 'Guerra', 37: 'Faroeste',
  10759: 'Ação e Aventura', 10762: 'Infantil', 10763: 'Notícias',
  10764: 'Reality', 10765: 'Ficção científica e Fantasia',
  10766: 'Novela', 10767: 'Talk show', 10768: 'Guerra e Política',
}

/** El nombre del género en el idioma de la página, o `''` si no lo conocemos. */
export function nombreGenero(id: number | string, idioma: Idioma = 'es'): string {
  const nombres = idioma === 'pt' ? GENRE_NAMES_PT : idioma === 'en' ? GENEROS_EN : GENRE_NAMES
  return nombres[Number(id)] ?? ''
}

export const GENRE_EMOJIS: Record<number, string> = {
  28: '💥', 12: '🌍', 16: '🎨', 35: '😂', 80: '🔫', 99: '🎥',
  18: '🎭', 10751: '👨‍👩‍👧', 14: '🧙', 36: '📜', 27: '👻', 10402: '🎵',
  9648: '🔍', 10749: '💕', 878: '🚀', 53: '🕵️', 10752: '⚔️', 37: '🤠',
  10759: '🏃', 10762: '🧒', 10765: '🌌', 10766: '💔', 10767: '🎤', 10768: '🪖',
}
