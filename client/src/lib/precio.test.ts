import { describe, it, expect } from 'vitest'
import { partesPrecio, precioParaOrden, formatearPesos, calcularPrecioTotal } from './precio'
import { cantidadMinimaDe } from './requisitos'
import type { Precio } from '../types'

describe('partesPrecio', () => {
  it('unidad', () => {
    expect(partesPrecio({ unitario: 45000, escalas: [] })).toEqual({ tipo: 'unidad', valor: 45000 })
  })

  it('escala: toma la de menor minimo como punto de entrada', () => {
    expect(
      partesPrecio({
        unitario: null,
        escalas: [
          { cantidadMinima: 100, precioUnitario: 1900 },
          { cantidadMinima: 12, precioUnitario: 2500 },
        ],
      })
    ).toEqual({ tipo: 'escala', valor: 2500, minimo: 12 })
  })

  it('sin precio', () => {
    expect(partesPrecio({ unitario: null, escalas: [] })).toEqual({ tipo: 'consultar' })
  })
})

describe('precioParaOrden', () => {
  it('devuelve el precio de entrada o null', () => {
    expect(precioParaOrden({ unitario: 5000, escalas: [] })).toBe(5000)
    expect(precioParaOrden({ unitario: null, escalas: [] })).toBeNull()
  })
})

describe('formatearPesos', () => {
  it('separador de miles con punto y sin decimales', () => {
    expect(formatearPesos(45000)).toBe('$45.000')
    expect(formatearPesos(1250000)).toBe('$1.250.000')
  })
})

describe('precios antiguos o incompletos', () => {
  const guardados = [
    ['sin precio', undefined],
    ['precio nulo', null],
    ['precio vacío', {}],
    ['escalas nulas', { unitario: null, escalas: null }],
  ] as const

  it.each(guardados)('%s: se cotiza en vez de romper el catálogo', (_caso, guardado) => {
    const precio = guardado as unknown as Precio
    expect(partesPrecio(precio)).toEqual({ tipo: 'consultar' })
    expect(precioParaOrden(precio)).toBeNull()
    expect(calcularPrecioTotal(precio, 12)).toBeNull()
    expect(cantidadMinimaDe(precio)).toBe(1)
  })

  it('usa el unitario aunque falte el campo escalas', () => {
    const precio = { unitario: 5000 } as unknown as Precio
    expect(partesPrecio(precio)).toEqual({ tipo: 'unidad', valor: 5000 })
    expect(calcularPrecioTotal(precio, 2)).toEqual({ total: 10000, unitario: 5000 })
  })
})
