import { z } from 'zod'

// mensajes que ven las personas; los de Zod salen en ingles y por eso no se devuelven
export const MENSAJES_VALIDACION = {
  nombre: 'El nombre necesita al menos 2 caracteres.',
  especificacion:
    'El nombre de una especificación no puede llevar punto, empezar por $ ni ser constructor, prototype o __proto__.',
  precio: 'El precio debe ser un número entero de pesos mayor que 0.',
  escalasRepetidas: 'Cada escala debe empezar en una cantidad distinta.',
  nombreSinLetras: 'El nombre necesita al menos una letra.',
  contrasenaEnBlanco: 'La contraseña no puede ser solo espacios.',
  contrasenaLarga: 'La contraseña admite hasta 72 caracteres; las tildes y los emojis cuentan más.',
} as const

const PROPIOS = new Set<string>(Object.values(MENSAJES_VALIDACION))

// se recorta antes de medir: Mongoose recorta al guardar y un nombre de solo espacios quedaba vacio (500)
export const nombreObligatorio = z.string().trim().min(2, MENSAJES_VALIDACION.nombre).max(120)

/**
 * Texto para el campo `error` de una respuesta 400.
 * @returns El primer mensaje propio del error, o "Datos inválidos" si no hay ninguno.
 */
export function mensajeDeValidacion(error: z.ZodError): string {
  return error.issues.find((i) => PROPIOS.has(i.message))?.message ?? 'Datos inválidos'
}
