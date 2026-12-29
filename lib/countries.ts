import type { Idioma } from '@/lib/idioma'

export interface Country {
  code: string
  name: string
  flag: string
}

function flag(code: string): string {
  return [...code]
    .map(c => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65))
    .join('')
}

// Countries that TMDB supports for watch_region / streaming providers
export const COUNTRIES: Country[] = [
  // Latin America
  { code: 'AR', name: 'Argentina',             flag: flag('AR') },
  { code: 'BO', name: 'Bolivia',               flag: flag('BO') },
  { code: 'BR', name: 'Brasil',                flag: flag('BR') },
  { code: 'CL', name: 'Chile',                 flag: flag('CL') },
  { code: 'CO', name: 'Colombia',              flag: flag('CO') },
  { code: 'CR', name: 'Costa Rica',            flag: flag('CR') },
  { code: 'CU', name: 'Cuba',                  flag: flag('CU') },
  { code: 'EC', name: 'Ecuador',               flag: flag('EC') },
  { code: 'SV', name: 'El Salvador',           flag: flag('SV') },
  { code: 'GT', name: 'Guatemala',             flag: flag('GT') },
  { code: 'HN', name: 'Honduras',              flag: flag('HN') },
  { code: 'MX', name: 'México',                flag: flag('MX') },
  { code: 'NI', name: 'Nicaragua',             flag: flag('NI') },
  { code: 'PA', name: 'Panamá',                flag: flag('PA') },
  { code: 'PY', name: 'Paraguay',              flag: flag('PY') },
  { code: 'PE', name: 'Perú',                  flag: flag('PE') },
  { code: 'DO', name: 'Rep. Dominicana',       flag: flag('DO') },
  { code: 'UY', name: 'Uruguay',               flag: flag('UY') },
  { code: 'VE', name: 'Venezuela',             flag: flag('VE') },
  // Caribe (octubre de 2026: todos los que tienen plataformas en TMDB; Puerto
  // Rico va dentro de Estados Unidos y Haití no tiene datos)
  { code: 'AG', name: 'Antigua y Barbuda',     flag: flag('AG') },
  { code: 'BS', name: 'Bahamas',               flag: flag('BS') },
  { code: 'BB', name: 'Barbados',              flag: flag('BB') },
  { code: 'BZ', name: 'Belice',                flag: flag('BZ') },
  { code: 'GF', name: 'Guayana Francesa',      flag: flag('GF') },
  { code: 'GY', name: 'Guyana',                flag: flag('GY') },
  { code: 'TC', name: 'Islas Turcas y Caicos', flag: flag('TC') },
  { code: 'JM', name: 'Jamaica',               flag: flag('JM') },
  { code: 'LC', name: 'Santa Lucía',           flag: flag('LC') },
  { code: 'TT', name: 'Trinidad y Tobago',     flag: flag('TT') },
  // North America
  { code: 'US', name: 'Estados Unidos',  flag: flag('US') },
  { code: 'CA', name: 'Canadá',          flag: flag('CA') },
  // Europe
  { code: 'GB', name: 'Reino Unido',     flag: flag('GB') },
  // Irlanda, por las fichas en inglés (su desplegable de otros países).
  { code: 'IE', name: 'Irlanda',         flag: flag('IE') },
  { code: 'ES', name: 'España',          flag: flag('ES') },
  { code: 'FR', name: 'Francia',         flag: flag('FR') },
  { code: 'DE', name: 'Alemania',        flag: flag('DE') },
  { code: 'IT', name: 'Italia',          flag: flag('IT') },
  { code: 'PT', name: 'Portugal',        flag: flag('PT') },
  { code: 'NL', name: 'Países Bajos',    flag: flag('NL') },
  { code: 'BE', name: 'Bélgica',         flag: flag('BE') },
  { code: 'CH', name: 'Suiza',           flag: flag('CH') },
  { code: 'AT', name: 'Austria',         flag: flag('AT') },
  { code: 'SE', name: 'Suecia',          flag: flag('SE') },
  { code: 'NO', name: 'Noruega',         flag: flag('NO') },
  { code: 'DK', name: 'Dinamarca',       flag: flag('DK') },
  { code: 'FI', name: 'Finlandia',       flag: flag('FI') },
  { code: 'PL', name: 'Polonia',         flag: flag('PL') },
  { code: 'CZ', name: 'Rep. Checa',      flag: flag('CZ') },
  { code: 'HU', name: 'Hungría',         flag: flag('HU') },
  { code: 'RO', name: 'Rumania',         flag: flag('RO') },
  { code: 'GR', name: 'Grecia',          flag: flag('GR') },
  { code: 'TR', name: 'Turquía',         flag: flag('TR') },
  { code: 'RU', name: 'Rusia',           flag: flag('RU') },
  // Asia-Pacific
  { code: 'AU', name: 'Australia',       flag: flag('AU') },
  { code: 'NZ', name: 'Nueva Zelanda',   flag: flag('NZ') },
  { code: 'JP', name: 'Japón',           flag: flag('JP') },
  { code: 'KR', name: 'Corea del Sur',   flag: flag('KR') },
  { code: 'IN', name: 'India',           flag: flag('IN') },
  // Africa / Middle East
  { code: 'ZA', name: 'Sudáfrica',       flag: flag('ZA') },
  { code: 'SA', name: 'Arabia Saudita',  flag: flag('SA') },
]

export const DEFAULT_COUNTRY = 'AR'

/** Los nombres en portugués que no se escriben igual que en castellano. */
const NOMBRES_PT: Record<string, string> = {
  BO: 'Bolívia', CO: 'Colômbia', EC: 'Equador', NI: 'Nicarágua', PY: 'Paraguai', PE: 'Peru',
  DO: 'Rep. Dominicana', UY: 'Uruguai', AG: 'Antígua e Barbuda', BB: 'Barbados', GF: 'Guiana Francesa',
  GY: 'Guiana', TC: 'Ilhas Turks e Caicos', LC: 'Santa Lúcia', TT: 'Trinidad e Tobago',
  GB: 'Reino Unido', ES: 'Espanha', FR: 'França', DE: 'Alemanha', IT: 'Itália', NL: 'Países Baixos',
  CH: 'Suíça', AT: 'Áustria', SE: 'Suécia', FI: 'Finlândia', PL: 'Polônia', CZ: 'Tchéquia', HU: 'Hungria',
  RO: 'Romênia', GR: 'Grécia', RU: 'Rússia', AU: 'Austrália', NZ: 'Nova Zelândia', JP: 'Japão',
  KR: 'Coreia do Sul', IN: 'Índia', ZA: 'África do Sul', SA: 'Arábia Saudita',
}

/** El nombre del país en el idioma de la página (en inglés, el de `Intl`: "United States"). */
export function countryName(code: string, idioma: Idioma = 'es'): string {
  const pais = getCountry(code)
  const es = pais.name
  if (idioma === 'es') return es
  if (idioma === 'pt') return NOMBRES_PT[pais.code] ?? es
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? es
  } catch {
    return es
  }
}

/** El país en una frase en inglés: "in the United States", "in Mexico". */
export function enPaisEn(code: string): string {
  return `in ${/^(US|GB|NL|DO|BS|TC)$/.test(code) ? 'the ' : ''}${countryName(code, 'en')}`
}

export function getCountry(code: string): Country {
  return COUNTRIES.find(c => c.code === code) ?? COUNTRIES[0]
}
