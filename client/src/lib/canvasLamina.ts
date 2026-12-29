import type { Pixeles } from './lamina'

// Lo que la lámina necesita de un canvas. Va aparte porque jsdom no tiene canvas y los tests lo reemplazan.

// lado mayor de la copia que se analiza: de sobra para el color y para el gotero
const LADO = 240

/**
 * Lee los píxeles de una foto, reducida. La pide con CORS: Cloudinary lo permite, y sin ese permiso el
 * navegador no deja leer el canvas.
 */
export function leerPixeles(url: string): Promise<Pixeles> {
  return new Promise((resolve, reject) => {
    const imagen = new Image()
    imagen.crossOrigin = 'anonymous'
    imagen.onload = () => {
      const escala = Math.min(1, LADO / Math.max(imagen.naturalWidth, imagen.naturalHeight))
      const ancho = Math.max(1, Math.round(imagen.naturalWidth * escala))
      const alto = Math.max(1, Math.round(imagen.naturalHeight * escala))
      const canvas = document.createElement('canvas')
      canvas.width = ancho
      canvas.height = alto
      const contexto = canvas.getContext('2d', { willReadFrequently: true })
      if (!contexto) return reject(new Error('sin canvas'))
      try {
        contexto.drawImage(imagen, 0, 0, ancho, alto)
        resolve({ ancho, alto, datos: contexto.getImageData(0, 0, ancho, alto).data })
      } catch (error) {
        reject(error)
      }
    }
    imagen.onerror = () => reject(new Error('no se pudo cargar la foto'))
    imagen.src = url
  })
}

let lienzo: CanvasRenderingContext2D | null = null

/** Ancho de un texto con la letra de los títulos de la lámina (Poppins 600) al tamaño dado. */
export function medirTitulo(texto: string, tam: number): number {
  lienzo ??= document.createElement('canvas').getContext('2d')
  if (!lienzo) return texto.length * tam * 0.6
  lienzo.font = `600 ${tam}px Poppins, system-ui, sans-serif`
  return lienzo.measureText(texto).width
}
