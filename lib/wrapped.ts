import type { Idioma } from './idioma'

/**
 * Glynbox Wrapped: el resumen del año de cada usuario, para compartir.
 *
 *   - Página: `/wrapped/[usuario]/[año]` y `/en/wrapped/[usuario]/[año]`
 *     (app/wrapped/[usuario]/[anio]/wrapped.tsx).
 *   - Imágenes: `/api/share/wrapped/[usuario]/[año]` (vista previa del link,
 *     o la historia con `?formato=historia`), lib/wrapped-imagen.tsx.
 *   - Datos: `wrapped_anual(p_user, p_anio)` en Supabase
 *     (supabase-wrapped-2026-11.sql), la misma que va a usar la app.
 *
 * Este archivo no importa nada del servidor: lo usa `proxy.ts`.
 */

/**
 * Desde cuándo se ve el Wrapped de cada año: el 1 de diciembre de ese año a
 * las 0 h de Buenos Aires. Antes, la página y sus imágenes dan 404 (`proxy.ts`).
 *
 * Para probar antes de tiempo, cambiar el mes y día (ej. `'11-01T00:00:00-03:00'`).
 */
export const WRAPPED_ABRE = '12-01T00:00:00-03:00'

/** El primer año con Wrapped. Los anteriores no tienen datos útiles: 404. */
export const WRAPPED_PRIMER_ANIO = 2026

/**
 * Con menos títulos en el año no hay Wrapped (la función devuelve `hay_wrapped: false`).
 * Cuenta cada título una vez si en el año se vio, se calificó o se agregó a
 * "Ver después" (`wrapped_titulos_usuario`, supabase-wrapped-para-todos-2026-11.sql).
 */
export const WRAPPED_MINIMO = 5

/** El año de la URL, o `null` si no es un año de cuatro cifras. */
export function anioDeRuta(texto: string): number | null {
  return /^\d{4}$/.test(texto) ? Number(texto) : null
}

/** ¿Ya se puede ver el Wrapped de ese año? */
export function wrappedAbierto(anio: number, ahora: Date = new Date()): boolean {
  if (!Number.isInteger(anio) || anio < WRAPPED_PRIMER_ANIO) return false
  return ahora.getTime() >= new Date(`${anio}-${WRAPPED_ABRE}`).getTime()
}

/** `/wrapped/fer/2026` o `/en/wrapped/fer/2026`. */
export function rutaWrapped(idioma: Idioma, usuario: string, anio: number): string {
  return `${idioma === 'en' ? '/en' : ''}/wrapped/${encodeURIComponent(usuario)}/${anio}`
}

/** La imagen: vista previa del link (1200 × 630) o historia (1080 × 1920). */
export function rutaImagenWrapped(
  idioma: Idioma, usuario: string, anio: number, formato: 'link' | 'historia' = 'link',
): string {
  const qs = new URLSearchParams()
  if (formato === 'historia') { qs.set('formato', 'historia'); qs.set('jpg', '1') }
  if (idioma === 'en') qs.set('lang', 'en')
  const q = qs.toString()
  return `/api/share/wrapped/${encodeURIComponent(usuario)}/${anio}${q ? `?${q}` : ''}`
}

// ---------------------------------------------------------------------------
// Datos
// ---------------------------------------------------------------------------

export interface WrappedFavorita {
  media_type: 'movie' | 'tv'
  media_id: number
  titulo: string | null
  poster_path: string | null
  puntaje: number
}

/** Lo que devuelve `wrapped_anual` cuando hay Wrapped. */
export interface WrappedDatos {
  anio: number
  hay_wrapped: true
  /** Vistas del año (películas + series). */
  total: number
  /** Títulos vistos, calificados o agregados a "Ver después" en el año. */
  titulos: number
  calificados: number
  agregados: number
  peliculas: number
  series: number
  minutos_peliculas: number
  episodios: number
  horas: number
  genero_id: number | null
  plataforma_id: number | null
  plataforma_titulos: number | null
  puntaje_promedio: number | null
  puntajes: number
  top_pct: number | null
  usuarios_del_anio: number
  favoritas: WrappedFavorita[]
}

export type WrappedRespuesta = WrappedDatos | { anio: number; hay_wrapped: false; total: number }

export interface WrappedPerfil {
  id: string
  username: string
  display_name: string | null
  avatar_url: string | null
}

/** Una de las cuatro tarjetas, ya con su texto. */
export interface WrappedTarjeta {
  clave: 'genero' | 'puntaje' | 'persona' | 'series' | 'notas' | 'horas' | 'vistas' | 'agregados'
  titulo: string
  valor: string
}

/** Las horas vistas del año; `estimado` si incluye series contadas como una temporada. */
export interface WrappedHoras {
  horas: number
  estimado: boolean
}

/** Todo lo que dibujan la página y las imágenes, ya resuelto. */
export interface WrappedVista {
  perfil: WrappedPerfil
  datos: WrappedDatos
  /** El número grande y lo que cuenta. */
  numero: number
  numeroDice: string
  /** "y 12 series", si corresponde. */
  numeroExtra: string | null
  tarjetas: WrappedTarjeta[]
  /** El género favorito ya traducido, o null. */
  genero: string | null
  /** Lo de `wrapped_historias`, o null si falló (quedan los datos de `wrapped_anual`). */
  historias: WrappedHistorias | null
  /** La peor calificada del año, o null si no hay (menos de 3 calificadas o todas iguales). */
  peor: WrappedExtremo | null
  /** Las favoritas que se muestran: sin la peor, y 3 si va la peor al lado. */
  favoritas: WrappedFavorita[]
}

export interface WrappedPersona {
  id: number
  nombre: string
  /** profile_path de TMDB. */
  foto: string | null
  /** En cuántos de los títulos vistos en el año aparece. */
  titulos: number
  /** Hasta 4 de esos títulos, los más recientes primero. */
  posters: WrappedPoster[]
}

export interface WrappedPoster {
  titulo: string | null
  poster_path: string
}

export interface WrappedExtremo {
  media_type: 'movie' | 'tv'
  media_id: number
  titulo: string | null
  poster_path: string | null
  puntaje: number
}

/**
 * Lo que devuelve `wrapped_historias` (supabase-wrapped-historias-2026-12.sql):
 * lo de las pantallas nuevas. Cada dato es `null` si no alcanza para mostrarlo.
 */
export interface WrappedHistorias {
  /** Películas por su duración, episodios marcados por la suya y series sin episodios estimadas en una temporada. */
  horas_total: number
  minutos_peliculas: number
  minutos_episodios: number
  minutos_estimados: number
  /** Series vistas sin episodios marcados: su tiempo es una temporada estimada. */
  series_estimadas: number
  episodios: number
  actor: WrappedPersona | null
  actriz: WrappedPersona | null
  /** Sólo de películas. */
  director: WrappedPersona | null
  mejor: WrappedExtremo | null
  peor: WrappedExtremo | null
  /**
   * Mes (1 a 12) con más títulos y episodios vistos, sin fechas de cargas
   * masivas, con hasta 4 pósters de lo visto ese mes.
   */
  mes: { mes: number; cantidad: number; posters: WrappedPoster[] } | null
  /**
   * El género que se le pasó (`genero_id` de wrapped_anual), con hasta 4
   * pósters de ese género, lo mejor calificado primero.
   */
  genero: { id: number; posters: WrappedPoster[] } | null
}

/** Una pantalla de las historias. Las que no tienen datos ni se arman. */
export type WrappedPantalla =
  | { tipo: 'intro' }
  | { tipo: 'horas'; horas: number; estimadas: number }
  | { tipo: 'cantidad'; peliculas: number; series: number }
  | { tipo: 'genero'; nombre: string; posters: WrappedPoster[] }
  | { tipo: 'persona'; rol: 'actor' | 'actriz' | 'director'; persona: WrappedPersona }
  | { tipo: 'extremos'; mejor: WrappedExtremo; peor: WrappedExtremo }
  | { tipo: 'mes'; mes: number; cantidad: number; posters: WrappedPoster[] }
  /** `masQue`: el % de los usuarios del año que vio menos (100 − top %). */
  | { tipo: 'comunidad'; masQue: number }
  | { tipo: 'final' }

/**
 * Las pantallas en orden, salteando las que no tienen datos. Sin
 * `historias` (si la función nueva falla) quedan las que salen de
 * `wrapped_anual`, con las horas de antes.
 */
export function armarPantallas(vista: WrappedVista, historias: WrappedHistorias | null): WrappedPantalla[] {
  const { datos } = vista
  const h = historias
  const lista: (WrappedPantalla | null)[] = [
    { tipo: 'intro' },
    h
      ? (h.horas_total > 0 ? { tipo: 'horas', horas: h.horas_total, estimadas: h.series_estimadas } : null)
      : (datos.horas > 0 ? { tipo: 'horas', horas: datos.horas, estimadas: 0 } : null),
    datos.peliculas + datos.series > 0 ? { tipo: 'cantidad', peliculas: datos.peliculas, series: datos.series } : null,
    vista.genero
      ? {
          tipo: 'genero',
          nombre: vista.genero,
          // Por las dudas: sólo si los pósters son del mismo género que el nombre.
          posters: h?.genero && h.genero.id === datos.genero_id ? h.genero.posters : [],
        }
      : null,
    h?.actor ? { tipo: 'persona', rol: 'actor', persona: h.actor } : null,
    h?.actriz ? { tipo: 'persona', rol: 'actriz', persona: h.actriz } : null,
    h?.director ? { tipo: 'persona', rol: 'director', persona: h.director } : null,
    h?.mejor && h.peor ? { tipo: 'extremos', mejor: h.mejor, peor: h.peor } : null,
    h?.mes ? { tipo: 'mes', mes: h.mes.mes, cantidad: h.mes.cantidad, posters: h.mes.posters ?? [] } : null,
    // "Viste más que el X %": con top 100 % sería "más que el 0 %", y no se muestra.
    datos.top_pct != null && datos.top_pct < 100 ? { tipo: 'comunidad', masQue: 100 - datos.top_pct } : null,
    { tipo: 'final' },
  ]
  return lista.filter((p): p is WrappedPantalla => !!p)
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------

export function textosWrapped(idioma: Idioma) {
  const en = idioma === 'en'
  const num = (n: number, dec = 0) =>
    n.toLocaleString(en ? 'en-US' : 'es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec })
  return {
    num,
    titulo: (anio: number) => (en ? `My ${anio} on Glynbox` : `Mi ${anio} en Glynbox`),
    tituloPagina: (nombre: string, anio: number) =>
      en ? `${nombre}'s ${anio} Glynbox Wrapped` : `Glynbox Wrapped ${anio} de ${nombre}`,
    descripcion: (n: number, dice: string, anio: number) =>
      en ? `${num(n)} ${dice} in ${anio}. How many did you watch?` : `${num(n)} ${dice} en ${anio}. ¿Y vos cuántas viste?`,
    peliculas: (n: number) => (en ? (n === 1 ? 'movie watched' : 'movies watched') : n === 1 ? 'película vista' : 'películas vistas'),
    series: (n: number) => (en ? (n === 1 ? 'series watched' : 'series watched') : n === 1 ? 'serie vista' : 'series vistas'),
    calificados: (n: number) => (en ? (n === 1 ? 'title rated' : 'titles rated') : n === 1 ? 'título calificado' : 'títulos calificados'),
    agregados: (n: number) => (en ? (n === 1 ? 'title added to Watch later' : 'titles added to Watch later') : n === 1 ? 'título para ver después' : 'títulos para ver después'),
    ySeries: (n: number) => (en ? `and ${num(n)} ${n === 1 ? 'series' : 'series'}` : `y ${num(n)} ${n === 1 ? 'serie' : 'series'}`),
    tarjeta: {
      genero: en ? 'Top genre' : 'Género favorito',
      puntaje: en ? 'Average rating' : 'Puntaje promedio',
      series: en ? 'Series' : 'Series',
      notas: en ? 'Ratings given' : 'Calificaciones',
      vistas: en ? 'Watched' : 'Vistas',
      agregados: en ? 'Watch later' : 'Para ver después',
      horas: en ? 'Hours watched' : 'Horas vistas',
      // Incluye series sin episodios marcados, contadas como una temporada.
      horasEstimado: en ? 'Hours watched (est.)' : 'Horas vistas (estimado)',
      director: en ? 'Top director' : 'Director más visto',
      actor: en ? 'Top actor' : 'Actor más visto',
      actriz: en ? 'Top actress' : 'Actriz más vista',
    },
    favoritas: en ? 'Favorites of the year' : 'Favoritas del año',
    peor: en ? 'Liked it least' : 'La que menos me gustó',
    pie: en ? 'How many did you watch?' : '¿Y vos cuántas viste?',
    historias: {
      intro: (usuario: string, anio: number) => (en ? `@${usuario}'s ${anio} on Glynbox` : `El ${anio} de @${usuario} en Glynbox`),
      introAyuda: en ? 'Tap to go forward · hold to pause' : 'Tocá para avanzar · mantené apretado para pausar',
      horasAntes: (usuario: string) => (en ? `@${usuario} spent` : `@${usuario} pasó`),
      horas: (n: number) => (en ? (n === 1 ? 'hour' : 'hours') : n === 1 ? 'hora' : 'horas'),
      horasDespues: en ? 'watching movies and series' : 'mirando películas y series',
      horasEstimado: (n: number) =>
        en
          ? `Estimated: includes ${num(n)} series counted as one season each.`
          : `Estimado: incluye ${num(n)} ${n === 1 ? 'serie contada' : 'series contadas'} como una temporada cada una.`,
      cantidadAntes: (usuario: string) => (en ? `@${usuario} watched` : `@${usuario} vio`),
      peliculas: (n: number) => (en ? (n === 1 ? 'movie' : 'movies') : n === 1 ? 'película' : 'películas'),
      series: (n: number) => (en ? 'series' : n === 1 ? 'serie' : 'series'),
      ySeries: (n: number) => (en ? `and ${num(n)} series` : `y ${num(n)} ${n === 1 ? 'serie' : 'series'}`),
      genero: en ? 'Top genre of the year' : 'El género del año',
      persona: {
        actor: en ? 'Most watched actor' : 'El actor que más vio',
        actriz: en ? 'Most watched actress' : 'La actriz que más vio',
        director: en ? 'Most watched director' : 'El director que más vio',
      },
      enTitulos: (n: number, rol: 'actor' | 'actriz' | 'director') =>
        rol === 'director'
          ? (en ? `in ${num(n)} movies` : `en ${num(n)} películas`)
          : (en ? `in ${num(n)} titles` : `en ${num(n)} títulos`),
      extremos: en ? 'Best and worst of the year' : 'Lo mejor y lo peor del año',
      mejor: en ? 'Best' : 'La mejor',
      peor: en ? 'Worst' : 'La peor',
      mes: en ? 'Busiest month' : 'Su mes más cinéfilo',
      nombreMes: (mes: number) => {
        const s = new Date(Date.UTC(2000, mes - 1, 15)).toLocaleString(en ? 'en-US' : 'es-AR', { month: 'long', timeZone: 'UTC' })
        return s.charAt(0).toUpperCase() + s.slice(1)
      },
      mesCantidad: (n: number) => (en ? `${num(n)} titles and episodes` : `${num(n)} títulos y episodios`),
      // "Viste más que el X % de los usuarios de Glynbox".
      comunidadAntes: en ? 'You watched more than' : 'Viste más que el',
      comunidad: (masQue: number) => (en ? `${num(masQue)}%` : `${num(masQue)} %`),
      comunidadDespues: en ? 'of Glynbox users' : 'de los usuarios de Glynbox',
      anterior: en ? 'Previous' : 'Anterior',
      siguiente: en ? 'Next' : 'Siguiente',
      pausar: en ? 'Pause' : 'Pausar',
      seguir: en ? 'Play' : 'Seguir',
      deNuevo: en ? 'Watch again' : 'Ver de nuevo',
    },
    descargar: en ? 'Get Glynbox and make yours' : 'Descargá Glynbox y armá el tuyo',
    historia: en ? 'Download for stories' : 'Descargar para historias',
    verPerfil: en ? 'See profile' : 'Ver perfil',
    sinWrapped: {
      titulo: (anio: number) => (en ? `No ${anio} Wrapped yet` : `Todavía no hay Wrapped ${anio}`),
      texto: (usuario: string, total: number, anio: number) =>
        en
          ? `@${usuario} has ${num(total)} of the ${WRAPPED_MINIMO} movies or series needed for ${anio}. The Wrapped is built from what you watch, rate or add to Watch later during the year.`
          : `@${usuario} tiene ${num(total)} de las ${WRAPPED_MINIMO} películas o series que hacen falta en ${anio}. El Wrapped se arma con lo que ves, calificás o agregás a "Ver después" durante el año.`,
      invitacion: en
        ? 'Is it yours? Mark or rate what you watched on Glynbox and come back: it updates on its own.'
        : '¿Es tuyo? Marcá o calificá en Glynbox lo que viste y volvé: se actualiza solo.',
      boton: en ? 'Mark what I watched' : 'Marcar lo que vi',
    },
  }
}

/**
 * Las tarjetas en orden; si falta alguna de las principales (género, horas y
 * puntaje promedio), se completa con las de respaldo, hasta cuatro.
 */
export function armarTarjetas(
  datos: WrappedDatos,
  idioma: Idioma,
  extra: { genero: string | null; horas: WrappedHoras | null; historias: WrappedHistorias | null },
): WrappedTarjeta[] {
  const t = textosWrapped(idioma)
  const { horas, historias: h } = extra
  // El primer respaldo: el director más visto; si no hay, el actor; si no, la actriz.
  const persona: WrappedTarjeta | null = h?.director
    ? { clave: 'persona', titulo: t.tarjeta.director, valor: h.director.nombre }
    : h?.actor
      ? { clave: 'persona', titulo: t.tarjeta.actor, valor: h.actor.nombre }
      : h?.actriz
        ? { clave: 'persona', titulo: t.tarjeta.actriz, valor: h.actriz.nombre }
        : null
  const todas: (WrappedTarjeta | null)[] = [
    extra.genero ? { clave: 'genero', titulo: t.tarjeta.genero, valor: extra.genero } : null,
    horas && horas.horas > 0
      ? { clave: 'horas', titulo: horas.estimado ? t.tarjeta.horasEstimado : t.tarjeta.horas, valor: `${t.num(horas.horas)} h` }
      : null,
    datos.puntaje_promedio != null
      ? // Sin la estrella: la dibuja cada uno (las fuentes de las imágenes no la tienen).
      { clave: 'puntaje', titulo: t.tarjeta.puntaje, valor: t.num(datos.puntaje_promedio, 1) }
      : null,
    // Respaldo, en este orden.
    persona,
    datos.series > 0 && datos.peliculas > 0 ? { clave: 'series', titulo: t.tarjeta.series, valor: t.num(datos.series) } : null,
    datos.puntajes > 0 ? { clave: 'notas', titulo: t.tarjeta.notas, valor: t.num(datos.puntajes) } : null,
    // Para quien casi no marca vistas: lo que sí hizo en el año.
    datos.total > 0 && datos.total < WRAPPED_MINIMO ? { clave: 'vistas', titulo: t.tarjeta.vistas, valor: t.num(datos.total) } : null,
    (datos.agregados ?? 0) > 0 ? { clave: 'agregados', titulo: t.tarjeta.agregados, valor: t.num(datos.agregados) } : null,
  ]
  return todas.filter((x): x is WrappedTarjeta => !!x).slice(0, 4)
}
