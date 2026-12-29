import { Schema, model, Document, Types } from 'mongoose'
import {
  ESTADOS_PEDIDO,
  FAMILIAS,
  MEDIOS_PAGO,
  ORIGENES_PEDIDO,
  METODOS_ENTREGA,
  TIPOS_IMAGEN,
  type EstadoPedido,
  type Familia,
  type MedioPago,
  type MetodoEntrega,
  type OrigenPedido,
  type TipoImagen,
} from '../types/index.js'
import { siguienteNumero } from './Contador.js'

// ─── Subdocumentos ────────────────────────────────────────────────────────────

// subdocumento embebido intencional: guarda foto de la categoria al momento del pedido,
// si luego la renombran o cambian de familia el historico no se altera
interface ICategoriaEmbebida {
  _id: Types.ObjectId
  nombre: string
  familia: Familia
}

// mismo patron de snapshot que categoria - sin esto, dos pedidos de productos distintos en la misma
// categoria son indistinguibles para el admin (ver AdminPedidosPage)
interface IProductoEmbebido {
  _id: Types.ObjectId
  nombre: string
}

// esDimensionPersonalizada bloquea el avance a "en_produccion" hasta que el admin confirme a mano
// (ver confirmacionDimensionPersonalizada en IPedido y el chequeo en pedidos.service.ts)
interface IDimensiones {
  valor: number
  unidad: 'cm'
  esDimensionPersonalizada: boolean
}

// una por cada foto que el cliente adjunto al pedir; mimeType es el real, ya verificado por upload.ts
interface IImagenReferencia {
  nombreOriginal: string
  mimeType: TipoImagen
  tamano: number
  url: string
  // [DECISION] opcional — los pedidos anteriores solo tienen la url; el borrado en Cloudinary (#141) lo necesita.
  publicId?: string
}

// auditoria de cada cambio de estado - quien lo movio y cuando, para reclamos y seguimiento
interface IHistorialEstado {
  estadoAnterior: EstadoPedido | null
  estadoNuevo: EstadoPedido
  fecha: Date
  actor: Types.ObjectId
}

// snapshot del cliente al pedir - si luego cambia de celular, el taller conserva el numero con el que se hablo
interface IContacto {
  nombre: string
  telefono: string
}

// detalle es la direccion o el barrio; con "recoger" queda vacio
interface IEntrega {
  metodo: MetodoEntrega
  detalle: string
}

// anticipo registrado a mano por el taller - constancia, no una transaccion
interface IPago {
  monto: number
  medio: MedioPago
  registradoEn: Date
}

// ─── Documento principal ──────────────────────────────────────────────────────

export interface IPedido extends Document {
  // consecutivo para nombrar el pedido (TJ-0482); los anteriores no lo tienen. No sirve como permiso: es adivinable
  numero?: number
  // lo que sigue es obligatorio solo en los pedidos web; los que anota el taller no tienen cuenta ni especificacion
  cliente?: Types.ObjectId | null
  producto?: IProductoEmbebido
  categoria?: ICategoriaEmbebida
  descripcion: string
  dimensiones?: IDimensiones
  cantidad?: number
  colores?: string
  materiales?: string
  origen: OrigenPedido
  // quien lo anoto (cuenta del panel) y quien lo hace (nombre, todavia sin cuenta propia)
  registradoPor?: Types.ObjectId
  responsable?: string
  // la entrega anotada por el taller puede tener dia sin hora: fechaEntrega queda a las 23:59 de Bogota
  fechaSinHora: boolean
  imagenesReferencia: IImagenReferencia[]
  estado: EstadoPedido
  fechaSolicitud: Date
  contacto: IContacto
  entrega: IEntrega
  // lo que pidio el cliente; fechaEntrega es la acordada y solo la fija el taller
  fechaDeseada: Date | null
  fechaEntrega: Date | null
  pago: IPago | null
  // precio acordado del pedido completo; el saldo es total menos anticipo y no se guarda
  total: number | null
  // primera vez que el taller le escribio al cliente; mide la promesa de contacto
  contactadoEn: Date | null
  // el admin la marca explicito antes de avanzar a en_produccion cuando esDimensionPersonalizada es true
  confirmacionDimensionPersonalizada: boolean
  historialEstados: IHistorialEstado[]
}

// ─── Schemas ──────────────────────────────────────────────────────────────────
// { _id: false } en cada subdocumento: son datos embebidos, no entidades propias con su ciclo de vida

const categoriaEmbebidaSchema = new Schema<ICategoriaEmbebida>(
  {
    _id: { type: Schema.Types.ObjectId, required: true },
    nombre: { type: String, required: true },
    familia: { type: String, required: true, enum: FAMILIAS },
  },
  { _id: false },
)

const productoEmbebidoSchema = new Schema<IProductoEmbebido>(
  {
    _id: { type: Schema.Types.ObjectId, required: true },
    nombre: { type: String, required: true },
  },
  { _id: false },
)

const dimensionesSchema = new Schema<IDimensiones>(
  {
    valor: { type: Number, required: true },
    unidad: { type: String, default: 'cm' },
    esDimensionPersonalizada: { type: Boolean, required: true },
  },
  { _id: false },
)

const imagenReferenciaSchema = new Schema<IImagenReferencia>(
  {
    nombreOriginal: { type: String, required: true },
    mimeType: { type: String, enum: TIPOS_IMAGEN, default: 'image/jpeg' },
    tamano: { type: Number, required: true },
    url: { type: String, required: true },
    publicId: { type: String },
  },
  { _id: false },
)

const historialEstadoSchema = new Schema<IHistorialEstado>(
  {
    estadoAnterior: { type: String, enum: [...ESTADOS_PEDIDO, null], default: null },
    estadoNuevo: { type: String, required: true, enum: ESTADOS_PEDIDO },
    fecha: { type: Date, default: Date.now },
    actor: { type: Schema.Types.ObjectId, ref: 'Usuario', required: true },
  },
  { _id: false },
)

const contactoSchema = new Schema<IContacto>(
  { nombre: { type: String, required: true }, telefono: { type: String, required: true } },
  { _id: false },
)

const entregaSchema = new Schema<IEntrega>(
  { metodo: { type: String, enum: METODOS_ENTREGA, required: true }, detalle: { type: String, default: '' } },
  { _id: false },
)

const pagoSchema = new Schema<IPago>(
  {
    monto: { type: Number, required: true, min: 1 },
    medio: { type: String, enum: MEDIOS_PAGO, required: true },
    registradoEn: { type: Date, default: Date.now },
  },
  { _id: false },
)

// timestamps no viene de aqui: fechaSolicitud es explicito porque queremos ese nombre en la API,
// no createdAt/updatedAt genericos de mongoose
// los pedidos anteriores no tienen origen: al leerlos mongoose les pone 'web' y conservan sus obligatorios
function esWeb(this: IPedido): boolean {
  return this.origen === 'web'
}

const pedidoSchema = new Schema<IPedido>({
  numero: { type: Number, immutable: true },
  cliente: { type: Schema.Types.ObjectId, ref: 'Usuario', required: esWeb },
  producto: { type: productoEmbebidoSchema, required: esWeb },
  categoria: { type: categoriaEmbebidaSchema, required: esWeb },
  descripcion: { type: String, required: true },
  dimensiones: { type: dimensionesSchema, required: esWeb },
  cantidad: { type: Number, required: esWeb, min: 1 },
  colores: { type: String, required: esWeb },
  materiales: { type: String, required: esWeb },
  origen: { type: String, enum: ORIGENES_PEDIDO, default: 'web' },
  registradoPor: { type: Schema.Types.ObjectId, ref: 'Usuario' },
  responsable: { type: String },
  fechaSinHora: { type: Boolean, default: false },
  imagenesReferencia: { type: [imagenReferenciaSchema], default: [] },
  estado: { type: String, enum: ESTADOS_PEDIDO, default: 'recibido' },
  fechaSolicitud: { type: Date, default: Date.now },
  contacto: { type: contactoSchema, required: true },
  entrega: { type: entregaSchema, required: true },
  fechaDeseada: { type: Date, default: null },
  fechaEntrega: { type: Date, default: null },
  pago: { type: pagoSchema, default: null },
  total: { type: Number, default: null, min: 1 },
  contactadoEn: { type: Date, default: null },
  confirmacionDimensionPersonalizada: { type: Boolean, default: false },
  historialEstados: [historialEstadoSchema],
},
// [DECISION] optimisticConcurrency: los servicios leen, validan el estado en memoria y guardan. Sin chequear
// __v, una cancelacion del cliente y un avance del taller simultaneos ganaban los dos. El perdedor recibe
// VersionError, que errorHandler traduce a 409
{ optimisticConcurrency: true })

// ─── Indices ──────────────────────────────────────────────────────────────────
// las tres vistas que mas se consultan: "mis pedidos", el tablero del taller por estado,
// y filtrar los que necesitan revision manual de dimension
// sparse: los pedidos anteriores no tienen numero
pedidoSchema.index({ numero: 1 }, { unique: true, sparse: true })
pedidoSchema.index({ cliente: 1, estado: 1 })
pedidoSchema.index({ estado: 1, fechaSolicitud: -1 })
pedidoSchema.index({ 'dimensiones.esDimensionPersonalizada': 1 })

// [DECISION] se pide fuera de la transaccion de creacion: dentro, todos los envios chocarian en el mismo contador.
// El costo es que un envio que se aborta deja un hueco en la serie
pedidoSchema.pre('save', async function () {
  if (this.isNew && this.numero == null) this.numero = await siguienteNumero('pedido')
})

export const Pedido = model<IPedido>('Pedido', pedidoSchema)
