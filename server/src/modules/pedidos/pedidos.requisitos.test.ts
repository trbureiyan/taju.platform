import { describe, it, expect } from 'vitest'
import {
  cantidadMinimaDe,
  faltantesDeSolicitud,
  inicioDelDiaEnBogota,
  mensajeCantidadMinima,
  MENSAJE_FALTA_FECHA,
  MENSAJE_FALTA_REFERENCIA,
  MENSAJE_FECHA_PASADA,
  MENSAJE_FECHA_SIN_SERVICIO,
  MENSAJE_HORA_SIN_SERVICIO,
  limiteDeFecha,
} from './pedidos.requisitos.js'
import { FAMILIAS } from '../../types/index.js'

const ahora = new Date('2026-09-29T15:00:00.000Z')
const base = { fechaDeseada: new Date('2026-12-12T17:00:00.000Z'), cantidadReferencias: 1, cantidad: 1, cantidadMinima: 1, ahora }

describe('faltantesDeSolicitud', () => {
  it('una solicitud de papeleria con fecha esta completa sin imagen', () => {
    expect(faltantesDeSolicitud({ ...base, familia: 'papeleria', cantidadReferencias: 0 })).toEqual([])
  })

  it('un topper sin imagen de referencia no esta completo', () => {
    expect(faltantesDeSolicitud({ ...base, familia: 'toppers', cantidadReferencias: 0 })).toEqual([
      MENSAJE_FALTA_REFERENCIA,
    ])
  })

  it('un topper con una referencia esta completo', () => {
    expect(faltantesDeSolicitud({ ...base, familia: 'toppers', cantidadReferencias: 1 })).toEqual([])
  })

  it.each(FAMILIAS)('la fecha se pide en %s', (familia) => {
    expect(faltantesDeSolicitud({ ...base, familia, fechaDeseada: null, cantidadReferencias: 3 })).toEqual([
      MENSAJE_FALTA_FECHA,
    ])
  })
})

describe('minimo de la familia', () => {
  it('rechaza menos unidades que el minimo, con el porque y que hacer', () => {
    const faltan = faltantesDeSolicitud({ ...base, familia: 'superficies', cantidad: 5, cantidadMinima: 12 })
    expect(faltan).toEqual([mensajeCantidadMinima(12)])
    expect(faltan[0]).toMatch(/desde 12 unidades/)
    expect(faltan[0]).toMatch(/precio por escala/)
  })

  it('acepta justo el minimo y mas', () => {
    expect(faltantesDeSolicitud({ ...base, familia: 'superficies', cantidad: 12, cantidadMinima: 12 })).toEqual([])
    expect(faltantesDeSolicitud({ ...base, familia: 'superficies', cantidad: 30, cantidadMinima: 12 })).toEqual([])
  })

  it('cantidadMinimaDe usa la menor escala, o 1 sin escalas', () => {
    expect(cantidadMinimaDe([{ cantidadMinima: 50 }, { cantidadMinima: 12 }])).toBe(12)
    expect(cantidadMinimaDe([])).toBe(1)
  })
})

describe('fecha deseada no pasada', () => {
  it('inicioDelDiaEnBogota es la medianoche de Bogota, no la de UTC', () => {
    // 22:00 del 28 en Bogota ya es el 29 en UTC
    expect(inicioDelDiaEnBogota(new Date('2026-09-29T03:00:00.000Z')).toISOString()).toBe('2026-09-28T05:00:00.000Z')
  })

  it('rechaza una fecha anterior al dia de hoy en Bogota', () => {
    const faltan = faltantesDeSolicitud({ ...base, familia: 'papeleria', fechaDeseada: new Date('2026-09-28T04:59:00.000Z'), ahora: new Date('2026-09-29T03:00:00.000Z') })
    expect(faltan).toEqual([MENSAJE_FECHA_PASADA])
  })

  it('rechaza la de hoy en Bogota aunque en UTC ya sea otro dia', () => {
    const faltan = faltantesDeSolicitud({ ...base, familia: 'papeleria', fechaDeseada: new Date('2026-09-28T22:00:00.000Z'), ahora: new Date('2026-09-29T03:00:00.000Z') })
    expect(faltan).toEqual([MENSAJE_FECHA_PASADA])
  })

})

describe('hora de entrega', () => {
  const a = (cuando: string) => faltantesDeSolicitud({ ...base, familia: 'papeleria', fechaDeseada: new Date(cuando) })

  it.each(['2026-10-05T08:00:00-05:00', '2026-10-05T17:00:00-05:00', '2026-10-03T15:00:00-05:00'])('acepta %s', (cuando) => {
    expect(a(cuando)).toEqual([])
  })

  it.each(['2026-10-05T03:00:00-05:00', '2026-10-05T23:59:00-05:00', '2026-10-03T16:00:00-05:00'])('rechaza %s', (cuando) => {
    expect(a(cuando)).toEqual([MENSAJE_HORA_SIN_SERVICIO])
  })
})

describe('domingos y festivos', () => {
  const pedir = (dia: string) =>
    faltantesDeSolicitud({ ...base, familia: 'papeleria', fechaDeseada: new Date(`${dia}T12:00:00-05:00`) })

  it.each([
    ['un domingo', '2026-10-04'],
    ['un lunes festivo', '2026-10-12'],
    ['navidad', '2026-12-25'],
    ['el 1 de enero', '2027-01-01'],
    ['jueves santo', '2027-03-25'],
    ['el 31 de diciembre', '2026-12-31'],
  ])('no admite %s', (_caso, dia) => {
    expect(pedir(dia)).toEqual([MENSAJE_FECHA_SIN_SERVICIO])
  })

  it.each(['2026-12-30', '2027-01-02'])('admite %s', (dia) => {
    expect(pedir(dia)).toEqual([])
  })

  it('el dia se lee en Bogota: la noche del sabado no es domingo aunque en UTC lo sea', () => {
    const sabado = new Date('2026-10-03T23:00:00-05:00')
    expect(faltantesDeSolicitud({ ...base, familia: 'papeleria', fechaDeseada: sabado })).toEqual([MENSAJE_HORA_SIN_SERVICIO])
  })
})

describe('limiteDeFecha: un año calendario en Bogota', () => {
  // [ahora, ultimo dia admitido, primer dia que ya no]
  it.each([
    ['2028-02-29T15:00:00Z', '2029-02-28', '2029-03-01'],
    ['2027-02-28T15:00:00Z', '2028-02-28', '2028-02-29'],
    ['2026-12-31T15:00:00Z', '2027-12-31', '2028-01-01'],
    ['2027-01-01T15:00:00Z', '2028-01-01', '2028-01-02'],
    ['2027-01-01T04:59:59Z', '2027-12-31', '2028-01-01'],
    ['2027-01-01T05:00:00Z', '2028-01-01', '2028-01-02'],
  ])('el %s admite hasta %s y no %s', (ahora, ultimo, primero) => {
    const limite = limiteDeFecha(new Date(ahora))
    expect(limite.toISOString()).toBe(`${primero}T05:00:00.000Z`)
    expect(new Date(`${ultimo}T23:59:59-05:00`) < limite).toBe(true)
  })
})
