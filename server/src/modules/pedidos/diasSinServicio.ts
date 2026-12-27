// Dias en que no se entregan pedidos: domingos, festivos de Colombia y cierres anuales del taller. Espejo de
// client/src/lib/politicas.ts y horario.ts: si cambia una regla, cambia en los dos.
// Solo aplica a la fecha que pide el cliente; la que acuerda el taller (fechaEntrega) puede ser una excepcion.

// MM-DD
const CIERRES_ADICIONALES: readonly string[] = ['12-31']

const DIA_MS = 86_400_000

// mediodia UTC: sumar dias y leer la fecha ISO no depende de ninguna zona horaria
function utc(anio: number, mes: number, dia: number): Date {
  return new Date(Date.UTC(anio, mes - 1, dia, 12))
}

function sumarDias(fecha: Date, dias: number): Date {
  return new Date(fecha.getTime() + dias * DIA_MS)
}

// el lunes igual o posterior: un lunes se queda, un domingo avanza 1, un martes avanza 6...
function alLunes(fecha: Date): Date {
  return sumarDias(fecha, (8 - fecha.getUTCDay()) % 7)
}

function aIso(fecha: Date): string {
  return fecha.toISOString().slice(0, 10)
}

// domingo de Pascua, algoritmo gregoriano anonimo (Meeus/Jones/Butcher)
function pascua(anio: number): Date {
  const a = anio % 19
  const b = Math.floor(anio / 100)
  const c = anio % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31)
  const dia = ((h + l - 7 * m + 114) % 31) + 1
  return utc(anio, mes, dia)
}

const FESTIVOS_FIJOS: ReadonlyArray<readonly [number, number]> = [
  [1, 1], [5, 1], [7, 20], [8, 7], [12, 8], [12, 25],
]

// Ley Emiliani: se trasladan al lunes siguiente (si ya es lunes, se quedan)
const FESTIVOS_AL_LUNES: ReadonlyArray<readonly [number, number]> = [
  [1, 6], [3, 19], [6, 29], [8, 15], [10, 12], [11, 1], [11, 11],
]

// Ley 2578 de 2026: el 9 de julio (Virgen de Chiquinquira) es festivo desde ese año y se traslada al lunes
const ANIO_FESTIVO_CHIQUINQUIRA = 2026

/** @returns Las fechas `YYYY-MM-DD` de los festivos de Colombia del año (19 desde 2026; antes 18, o 17 si dos coinciden). */
export function festivosDelAnio(anio: number): ReadonlySet<string> {
  const domingoDePascua = pascua(anio)
  const fechas = [
    ...FESTIVOS_FIJOS.map(([mes, dia]) => utc(anio, mes, dia)),
    ...FESTIVOS_AL_LUNES.map(([mes, dia]) => alLunes(utc(anio, mes, dia))),
    ...(anio >= ANIO_FESTIVO_CHIQUINQUIRA ? [alLunes(utc(anio, 7, 9))] : []),
    sumarDias(domingoDePascua, -3), // Jueves Santo
    sumarDias(domingoDePascua, -2), // Viernes Santo
    alLunes(sumarDias(domingoDePascua, 39)), // Ascension
    alLunes(sumarDias(domingoDePascua, 60)), // Corpus Christi
    alLunes(sumarDias(domingoDePascua, 68)), // Sagrado Corazon
  ]
  return new Set(fechas.map(aIso))
}

/** @param instante - Momento pedido; el dia se lee en Bogota (UTC-5, sin horario de verano). */
export function esDiaSinServicio(instante: Date): boolean {
  const fecha = new Date(instante.getTime() - 5 * 3_600_000)
  const dia = aIso(fecha)
  return (
    fecha.getUTCDay() === 0 ||
    CIERRES_ADICIONALES.includes(dia.slice(5)) ||
    festivosDelAnio(fecha.getUTCFullYear()).has(dia)
  )
}
