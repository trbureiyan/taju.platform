import { z } from 'zod'
import { soloVisible } from './texto.js'

// tope contra errores de digitacion en precios y anticipos, no una regla del negocio
export const MONTO_MAXIMO = 100_000_000

// mensajes que ven las personas; los de Zod salen en ingles y por eso no se devuelven
export const MENSAJES_VALIDACION = {
  nombre: 'El nombre necesita al menos 2 caracteres.',
  especificacion:
    'El nombre de una especificación no puede llevar punto, empezar por $ ni ser constructor, prototype o __proto__.',
  precio: 'El precio debe ser un número entero de pesos mayor que 0.',
  precioMaximo: 'El precio admite hasta $100.000.000. Revisa que no sobren ceros.',
  escalasRepetidas: 'Cada escala debe empezar en una cantidad distinta.',
  escalaImposible: 'Ninguna escala puede empezar en más de 10.000 unidades: es lo máximo que se puede pedir.',
  imagenInvalida: 'Las imágenes del producto deben ser direcciones https.',
  colorInvalido: 'El color debe tener la forma #RRGGBB.',
  colorSinFoto: 'Para guardar el color hay que decir sobre qué foto principal se eligió.',
  medidaCategoria: 'Las medidas sugeridas admiten hasta 1.000 cm, con un decimal como máximo.',
  especificacionLarga: 'Un producto admite hasta 30 especificaciones, con nombres de 60 caracteres y valores de 200.',
  nombreSinLetras: 'El nombre necesita al menos una letra.',
  contrasenaEnBlanco: 'La contraseña no puede ser solo espacios.',
  contrasenaLarga: 'La contraseña admite hasta 72 caracteres; las tildes y los emojis cuentan más.',
} as const

const PROPIOS = new Set<string>(Object.values(MENSAJES_VALIDACION))

// se recorta antes de medir: Mongoose recorta al guardar y un nombre de solo espacios quedaba vacio (500)
export const nombreObligatorio = z
  .string()
  .trim()
  .refine((t) => soloVisible(t).length >= 2, MENSAJES_VALIDACION.nombre)
  .max(120)

/**
 * Texto para el campo `error` de una respuesta 400.
 * @returns El primer mensaje propio del error, o "Datos inválidos" si no hay ninguno.
 */
export function mensajeDeValidacion(error: z.ZodError): string {
  return error.issues.find((i) => PROPIOS.has(i.message))?.message ?? 'Datos inválidos'
}
