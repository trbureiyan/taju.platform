// espejo de server/src/lib/texto.ts
// relleno que no se ve: caracteres de formato e ignorables (U+200B, U+3164...), controles, espacios y el braille en blanco
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\s\u2800]/gu

/** El texto sin nada invisible. Solo para medir: los emojis compuestos usan esos caracteres y no se deben guardar asi. */
export function soloVisible(texto: string): string {
  return texto.replace(INVISIBLE, '')
}
