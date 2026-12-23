import { describe, it, expect } from 'vitest'
import { validarFechaDeseada, ultimaFechaPermitida } from './fechaDeseada'
import { MENSAJE_FALTA_FECHA } from './requisitos'

const sabadoEnLaTarde = new Date('2026-10-03T15:00:00-05:00') // el primer dia disponible es el lunes 5

describe('validarFechaDeseada', () => {
  it('sin fecha, pide la fecha', () => {
    expect(validarFechaDeseada('', sabadoEnLaTarde)).toBe(MENSAJE_FALTA_FECHA)
  })

  it('antes del primer dia disponible dice cual es', () => {
    expect(validarFechaDeseada('2026-10-04', sabadoEnLaTarde)).toBe(
      'Esa fecha es muy pronto para producirla. El primer día disponible es el lunes, 5 de octubre.',
    )
  })

  it('un domingo posterior al minimo explica que no hay servicio y el siguiente dia', () => {
    expect(validarFechaDeseada('2026-10-11', sabadoEnLaTarde)).toMatch(/Los domingos no hay servicio/)
  })

  it('un lunes festivo explica que el taller esta cerrado', () => {
    expect(validarFechaDeseada('2026-10-12', sabadoEnLaTarde)).toMatch(/festivo y el taller está cerrado/)
  })

  it('no admite una fecha a mas de un año', () => {
    expect(validarFechaDeseada('2027-10-02', sabadoEnLaTarde)).toBeNull()
    expect(validarFechaDeseada('2027-10-05', sabadoEnLaTarde)).toMatch(/hasta un año/)
    expect(validarFechaDeseada('9999-01-04', sabadoEnLaTarde)).toMatch(/hasta un año/)
  })

  it('un dia con servicio a partir del minimo es valido', () => {
    expect(validarFechaDeseada('2026-10-05', sabadoEnLaTarde)).toBeNull()
    expect(validarFechaDeseada('2026-10-10', sabadoEnLaTarde)).toBeNull() // sabado
  })
})

describe('ultimaFechaPermitida: un año calendario en Bogota', () => {
  it.each([
    ['2028-02-29T15:00:00Z', '2029-02-28'],
    ['2027-02-28T15:00:00Z', '2028-02-28'],
    ['2026-12-31T15:00:00Z', '2027-12-31'],
    ['2027-01-01T15:00:00Z', '2028-01-01'],
    ['2027-01-01T04:59:59Z', '2027-12-31'],
    ['2027-01-01T05:00:00Z', '2028-01-01'],
  ])('el %s admite hasta %s', (ahora, ultimo) => {
    expect(ultimaFechaPermitida(new Date(ahora))).toBe(ultimo)
  })

  it('desde un 29 de febrero acepta el 28 del año siguiente y ya no el 1 de marzo', () => {
    const bisiesto = new Date('2028-02-29T15:00:00Z')
    expect(validarFechaDeseada('2029-02-28', bisiesto)).toBeNull()
    expect(validarFechaDeseada('2029-03-01', bisiesto)).toMatch(/hasta un año/)
  })
})
