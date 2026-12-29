import { describe, expect, it } from 'vitest'
import { colorEnPunto, coloresDeFoto, precioLamina, tamanoTitulo, textoSobre } from './lamina'

// foto de prueba: franjas de color en las proporciones pedidas, en una sola fila
function foto(...franjas: [number, number, number, number][]) {
  const datos = new Uint8ClampedArray(franjas.flatMap(([r, g, b, n]) => Array.from({ length: n }, () => [r, g, b, 255]).flat()))
  return { ancho: datos.length / 4, alto: 1, datos }
}

const BLANCO = [240, 240, 236] as const
const AZUL = [21, 43, 144] as const
const ROJO = [181, 10, 17] as const

describe('coloresDeFoto', () => {
  it('toma el color predominante sin contar blancos ni grises, y no un promedio', () => {
    const { predominante, muestras } = coloresDeFoto(foto([...BLANCO, 60], [...AZUL, 30], [...ROJO, 10]))!

    expect(predominante).toBe('#152B90')
    // el blanco y el rojo quedan a un toque
    expect(muestras).toEqual(['#152B90', '#F0F0EC', '#B50A11'])
  })

  it('si la foto casi no tiene color, usa el que mas ocupa', () => {
    expect(coloresDeFoto(foto([...BLANCO, 95], [...AZUL, 5]))!.predominante).toBe('#F0F0EC')
  })

  it('una imagen sin pixeles visibles no da color', () => {
    expect(coloresDeFoto({ ancho: 1, alto: 1, datos: new Uint8ClampedArray([0, 0, 0, 0]) })).toBeNull()
  })
})

describe('colorEnPunto', () => {
  it('lee el color alrededor del punto tocado, tambien en los bordes', () => {
    const imagen = foto([...AZUL, 10], [...ROJO, 10])

    expect(colorEnPunto(imagen, 0, 0)).toBe('#152B90')
    expect(colorEnPunto(imagen, 1, 1)).toBe('#B50A11')
  })
})

describe('textoSobre', () => {
  it('pone texto claro sobre oscuro y tinta sobre claro', () => {
    expect(textoSobre('#152B90').nombre).toBe('blanco')
    expect(textoSobre('#F6C21B').nombre).toBe('oscuro')
  })

  it('cualquier color que se elija deja el texto legible (4,5 a 1 o mas)', () => {
    const pasos = ['00', '33', '55', '66', '77', '88', '99', 'AA', 'CC', 'FF']
    const peor = Math.min(...pasos.flatMap((r) => pasos.flatMap((g) => pasos.map((b) => textoSobre(`#${r}${g}${b}`).contraste))))

    expect(peor).toBeGreaterThanOrEqual(4.5)
  })
})

describe('tamanoTitulo', () => {
  // medida de mentira, proporcional a letras y tamano: jsdom no tiene canvas
  const medir = (texto: string, tam: number) => texto.length * tam * 0.55

  it('un nombre corto va en una linea y grande', () => {
    expect(tamanoTitulo('Cajas balón', medir)).toBe(60)
  })

  it('un nombre medio se parte en dos lineas sin bajar de 36', () => {
    const tam = tamanoTitulo('Topper 3D de cumpleaños con nombre', medir)

    expect(tam).toBeLessThanOrEqual(52)
    expect(tam).toBeGreaterThanOrEqual(36)
  })

  it('cuanto mas texto, mas pequeño, y nunca menos de 28', () => {
    const largo = 'Llaveros de promoción 2025 en acrílico espejo con dije de birrete y el nombre grabado de cada persona'

    expect(tamanoTitulo(largo, medir)).toBe(28)
  })

  it('una palabra que no cabe a lo ancho encoge el titulo', () => {
    expect(tamanoTitulo('Supercalifragilistico', medir)).toBeLessThan(48)
  })
})

describe('precioLamina', () => {
  it('con escalas anuncia el precio de entrada y su minimo', () => {
    const escalas = [{ cantidadMinima: 50, precioUnitario: 1200 }, { cantidadMinima: 12, precioUnitario: 1500 }]

    expect(precioLamina({ unitario: null, escalas })).toEqual({ antes: 'desde · mínimo 12 unidades', cifra: '$1.500', conCifra: true })
  })

  it('con precio unitario dice por unidad', () => {
    expect(precioLamina({ unitario: 9000, escalas: [] })).toEqual({ antes: 'por unidad', cifra: '$9.000', conCifra: true })
  })

  it('sin precio invita a cotizar', () => {
    expect(precioLamina({ unitario: null, escalas: [] })).toEqual({ antes: '', cifra: 'A cotizar', conCifra: false })
  })
})
