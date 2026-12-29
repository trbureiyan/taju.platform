import { Schema, model } from 'mongoose'

interface IContador {
  _id: string
  valor: number
}

const contadorSchema = new Schema<IContador>(
  { _id: { type: String, required: true }, valor: { type: Number, required: true } },
  { versionKey: false },
)

export const Contador = model<IContador>('Contador', contadorSchema)

/**
 * Entrega el siguiente número de una serie, sin repetir aunque lleguen varios a la vez ($inc es atómico).
 * @param serie - Nombre de la serie, ej. `pedido`.
 */
export async function siguienteNumero(serie: string): Promise<number> {
  const contador = await Contador.findOneAndUpdate(
    { _id: serie },
    { $inc: { valor: 1 } },
    { upsert: true, returnDocument: 'after' },
  )
  return contador.valor
}
