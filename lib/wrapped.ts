import { localeDe, tr, type Idioma } from './idioma'

/**
 * Glynbox Wrapped: el resumen del año de cada usuario, para compartir.
 *
 *   - Página: `/wrapped/[usuario]/[año]`, y lo mismo con `/en` y `/pt` adelante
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

/** `/wrapped/fer/2026`, `/en/wrapped/fer/2026` o `/pt/wrapped/fer/2026`. */
export function rutaWrapped(idioma: Idioma, usuario: string, anio: number): string {
  return `${idioma === 'es' ? '' : `/${idioma}`}/wrapped/${encodeURIComponent(usuario)}/${anio}`
}

/** La imagen: vista previa del link (1200 × 630) o historia (1080 × 1920). */
export function rutaImagenWrapped(
  idioma: Idioma, usuario: string, anio: number, formato: 'link' | 'historia' = 'link',
): string {
  const qs = new URLSearchParams()
  if (formato === 'historia') { qs.set('formato', 'historia'); qs.set('jpg', '1') }
  if (idioma !== 'es') qs.set('lang', idioma)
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
  /** Va con la letra de los nombres, más chica y hasta dos renglones. */
  largo?: boolean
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
  const t = <T,>(es: T, pt: T, en: T): T => tr(idioma, es, pt, en)
  const locale = localeDe(idioma)
  const num = (n: number, dec = 0) =>
    n.toLocaleString(locale, { minimumFractionDigits: dec, maximumFractionDigits: dec })
  /** Singular o plural. */
  const pl = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios)
  return {
    num,
    titulo: (anio: number) => t(`Mi ${anio} en Glynbox`, `Meu ${anio} no Glynbox`, `My ${anio} on Glynbox`),
    tituloPagina: (nombre: string, anio: number) =>
      t(`Glynbox Wrapped ${anio} de ${nombre}`, `Glynbox Wrapped ${anio} de ${nombre}`, `${nombre}'s ${anio} Glynbox Wrapped`),
    descripcion: (n: number, dice: string, anio: number) =>
      t(
        `${num(n)} ${dice} en ${anio}. ¿Y vos cuántas viste?`,
        `${num(n)} ${dice} em ${anio}. E você, quantos viu?`,
        `${num(n)} ${dice} in ${anio}. How many did you watch?`,
      ),
    peliculas: (n: number) =>
      t(pl(n, 'película vista', 'películas vistas'), pl(n, 'filme visto', 'filmes vistos'), pl(n, 'movie watched', 'movies watched')),
    series: (n: number) => t(pl(n, 'serie vista', 'series vistas'), pl(n, 'série vista', 'séries vistas'), 'series watched'),
    calificados: (n: number) =>
      t(pl(n, 'título calificado', 'títulos calificados'), pl(n, 'título com nota', 'títulos com nota'), pl(n, 'title rated', 'titles rated')),
    agregados: (n: number) =>
      t(
        pl(n, 'título para ver después', 'títulos para ver después'),
        pl(n, 'título para ver depois', 'títulos para ver depois'),
        pl(n, 'title added to Watch later', 'titles added to Watch later'),
      ),
    ySeries: (n: number) =>
      t(`y ${num(n)} ${pl(n, 'serie', 'series')}`, `e ${num(n)} ${pl(n, 'série', 'séries')}`, `and ${num(n)} series`),
    tarjeta: {
      genero: t('Género favorito', 'Gênero favorito', 'Top genre'),
      puntaje: t('Puntaje promedio', 'Nota média', 'Average rating'),
      series: t('Series', 'Séries', 'Series'),
      notas: t('Calificaciones', 'Notas', 'Ratings given'),
      vistas: t('Vistas', 'Vistos', 'Watched'),
      agregados: t('Para ver después', 'Para ver depois', 'Watch later'),
      horas: t('Horas vistas', 'Horas vistas', 'Hours watched'),
      // Incluye series sin episodios marcados, contadas como una temporada.
      horasEstimado: t('Horas vistas (estimado)', 'Horas vistas (estimativa)', 'Hours watched (est.)'),
      director: t('Director más visto', 'Diretor mais visto', 'Top director'),
      actor: t('Actor más visto', 'Ator mais visto', 'Top actor'),
      actriz: t('Actriz más vista', 'Atriz mais vista', 'Top actress'),
    },
    favoritas: t('Favoritas del año', 'Favoritos do ano', 'Favorites of the year'),
    peor: t('La que menos me gustó', 'O que menos gostei', 'Liked it least'),
    pie: t('¿Y vos cuántas viste?', 'E você, quantos viu?', 'How many did you watch?'),
    historias: {
      /** Cómo se llama cada pantalla para el lector de pantalla. */
      rol: t('historia', 'história', 'story'),
      intro: (usuario: string, anio: number) =>
        t(`El ${anio} de @${usuario} en Glynbox`, `O ${anio} de @${usuario} no Glynbox`, `@${usuario}'s ${anio} on Glynbox`),
      introAyuda: t(
        'Tocá para avanzar · mantené apretado para pausar',
        'Toque para avançar · segure para pausar',
        'Tap to go forward · hold to pause',
      ),
      horasAntes: (usuario: string) => t(`@${usuario} pasó`, `@${usuario} passou`, `@${usuario} spent`),
      horas: (n: number) => t(pl(n, 'hora', 'horas'), pl(n, 'hora', 'horas'), pl(n, 'hour', 'hours')),
      horasDespues: t('mirando películas y series', 'vendo filmes e séries', 'watching movies and series'),
      horasEstimado: (n: number) =>
        t(
          `Estimado: incluye ${num(n)} ${pl(n, 'serie contada', 'series contadas')} como una temporada cada una.`,
          `Estimativa: inclui ${num(n)} ${pl(n, 'série contada', 'séries contadas')} como uma temporada cada.`,
          `Estimated: includes ${num(n)} series counted as one season each.`,
        ),
      cantidadAntes: (usuario: string) => t(`@${usuario} vio`, `@${usuario} viu`, `@${usuario} watched`),
      peliculas: (n: number) => t(pl(n, 'película', 'películas'), pl(n, 'filme', 'filmes'), pl(n, 'movie', 'movies')),
      series: (n: number) => t(pl(n, 'serie', 'series'), pl(n, 'série', 'séries'), 'series'),
      ySeries: (n: number) =>
        t(`y ${num(n)} ${pl(n, 'serie', 'series')}`, `e ${num(n)} ${pl(n, 'série', 'séries')}`, `and ${num(n)} series`),
      genero: t('El género del año', 'O gênero do ano', 'Top genre of the year'),
      persona: {
        actor: t('El actor que más vio', 'O ator que mais viu', 'Most watched actor'),
        actriz: t('La actriz que más vio', 'A atriz que mais viu', 'Most watched actress'),
        director: t('El director que más vio', 'O diretor que mais viu', 'Most watched director'),
      },
      enTitulos: (n: number, rol: 'actor' | 'actriz' | 'director') =>
        rol === 'director'
          ? t(`en ${num(n)} películas`, `em ${num(n)} filmes`, `in ${num(n)} movies`)
          : t(`en ${num(n)} títulos`, `em ${num(n)} títulos`, `in ${num(n)} titles`),
      extremos: t('Lo mejor y lo peor del año', 'O melhor e o pior do ano', 'Best and worst of the year'),
      mejor: t('La mejor', 'O melhor', 'Best'),
      peor: t('La peor', 'O pior', 'Worst'),
      mes: t('Su mes más cinéfilo', 'O mês mais cinéfilo', 'Busiest month'),
      nombreMes: (mes: number) => {
        const s = new Date(Date.UTC(2000, mes - 1, 15)).toLocaleString(locale, { month: 'long', timeZone: 'UTC' })
        return s.charAt(0).toUpperCase() + s.slice(1)
      },
      mesCantidad: (n: number) =>
        t(`${num(n)} títulos y episodios`, `${num(n)} títulos e episódios`, `${num(n)} titles and episodes`),
      // "Viste más que el X % de los usuarios de Glynbox".
      comunidadAntes: t('Viste más que el', 'Você viu mais que', 'You watched more than'),
      comunidad: (masQue: number) => t(`${num(masQue)} %`, `${num(masQue)}%`, `${num(masQue)}%`),
      comunidadDespues: t('de los usuarios de Glynbox', 'dos usuários do Glynbox', 'of Glynbox users'),
      anterior: t('Anterior', 'Anterior', 'Previous'),
      siguiente: t('Siguiente', 'Próxima', 'Next'),
      pausar: t('Pausar', 'Pausar', 'Pause'),
      seguir: t('Seguir', 'Continuar', 'Play'),
      deNuevo: t('Ver de nuevo', 'Ver de novo', 'Watch again'),
    },
    descargar: t('Descargá Glynbox y armá el tuyo', 'Baixe o Glynbox e monte o seu', 'Get Glynbox and make yours'),
    historia: t('Descargar para historias', 'Baixar para os stories', 'Download for stories'),
    verPerfil: t('Ver perfil', 'Ver perfil', 'See profile'),
    sinWrapped: {
      titulo: (anio: number) => t(`Todavía no hay Wrapped ${anio}`, `Ainda não há Wrapped ${anio}`, `No ${anio} Wrapped yet`),
      texto: (usuario: string, total: number, anio: number) =>
        t(
          `@${usuario} tiene ${num(total)} de las ${WRAPPED_MINIMO} películas o series que hacen falta en ${anio}. El Wrapped se arma con lo que ves, calificás o agregás a "Ver después" durante el año.`,
          `@${usuario} tem ${num(total)} dos ${WRAPPED_MINIMO} filmes ou séries necessários em ${anio}. O Wrapped é montado com o que cada pessoa vê, dá nota ou adiciona ao "Ver depois" durante o ano.`,
          `@${usuario} has ${num(total)} of the ${WRAPPED_MINIMO} movies or series needed for ${anio}. The Wrapped is built from what you watch, rate or add to Watch later during the year.`,
        ),
      invitacion: t(
        '¿Es tuyo? Marcá o calificá en Glynbox lo que viste y volvé: se actualiza solo.',
        'É seu? Marque ou dê nota no Glynbox ao que você viu e volte: ele se atualiza sozinho.',
        'Is it yours? Mark or rate what you watched on Glynbox and come back: it updates on its own.',
      ),
      boton: t('Marcar lo que vi', 'Marcar o que eu vi', 'Mark what I watched'),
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
    extra.genero
      ? {
          clave: 'genero', titulo: t.tarjeta.genero, valor: extra.genero,
          // "Ficção científica" no entra en un renglón.
          ...(idioma === 'pt' && extra.genero.length > 15 && { largo: true }),
        }
      : null,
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
