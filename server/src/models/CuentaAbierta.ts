import { Schema, model, Document, Types } from 'mongoose'

/**
 * Cliente de confianza que paga despues (una cuenta de cobro a fin de mes). Se identifica por el celular porque
 * lo que anota el taller no tiene cuenta. Marcarlo solo exime del anticipo al pasar a produccion.
 */
export interface ICuentaAbierta extends Document {
  telefono: string
  nombre: string
  marcadoPor: Types.ObjectId
  marcadoEn: Date
}

const cuentaAbiertaSchema = new Schema<ICuentaAbierta>({
  telefono: { type: String, required: true, unique: true },
  nombre: { type: String, required: true },
  marcadoPor: { type: Schema.Types.ObjectId, ref: 'Usuario', required: true },
  marcadoEn: { type: Date, default: Date.now },
})

export const CuentaAbierta = model<ICuentaAbierta>('CuentaAbierta', cuentaAbiertaSchema)
