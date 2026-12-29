import { createHash } from 'node:crypto'
import mongoose, { type ClientSession, Types, type HydratedDocument } from 'mongoose'
import { Pedido, type IPedido } from '../../models/Pedido.js'
import { Categoria } from '../../models/Categoria.js'
import { Producto } from '../../models/Producto.js'
import { Usuario } from '../../models/Usuario.js'
import { IdempotenciaPedido } from '../../models/IdempotenciaPedido.js'
import { subirImagen, eliminarImagen } from '../../lib/cloudinary.js'
import { FLUJO_PEDIDO, type EstadoPedido, type Familia, type MedioPago, type MetodoEntrega, type TipoImagen } from '../../types/index.js'
import { AppError } from '../../lib/errors.js'
import {
  cantidadMinimaDe,
  HORAS_QUE_CUENTA_UN_CANCELADO,
  faltantesDeSolicitud,
  limiteDeFecha,
  MENSAJE_PEDIDOS_PENDIENTES,
  PEDIDOS_PENDIENTES_MAXIMOS,
} from './pedidos.requisitos.js'
import { tieneCuentaAbierta } from './pedidos.cuentas.service.js'
import { exigirAnticipoDentroDelTotal } from './pedidos.saldo.js'

// lo que el taller aun no ha confirmado: cuenta para el tope por cuenta y el cliente todavia puede cancelarlo
const ESTADOS_SIN_CONFIRMAR: readonly EstadoPedido[] = ['recibido', 'en_revision']
// haber llegado aqui exige que el taller hablara con el cliente. 'cancelado' queda fuera: lo logra cualquiera solo,
// salvo que el historial diga que antes estuvo confirmado (ver exigirCupo)
const ESTADOS_DE_CLIENTE_CONOCIDO: readonly EstadoPedido[] = ['confirmado', 'en_produccion', 'listo_para_entrega', 'entregado']

// ─── Creacion ─────────────────────────────────────────────────────────────────

// cubre doble click y reintentos de red, que llegan en segundos; mas largo empezaria a frenar pedidos legitimos
const VENTANA_IDEMPOTENCIA_MS = 60_000

const MENSAJE_PEDIDO_DUPLICADO =
  'Ya recibimos este mismo pedido hace un momento. Revisa Mis pedidos antes de enviarlo otra vez.'

// [DECISION] clave = hash de clienteId + productoId + fechaDeseada + el resto de la especificacion, no solo los
// tres primeros - un doble click o un reintento mandan el payload identico, asi que igual se detectan, y un
// cliente profesional que pide dos variantes del mismo producto para la misma fecha no queda bloqueado.
// Los archivos entran como hash de su contenido, no como nombre/tamano: dos pedidos con el mismo texto pero
// fotos de referencia distintas son pedidos distintos, y metadata (nombre, peso) no lo garantiza igual que el
// contenido. El hash es rapido (sha256 sobre <=3 buffers de max 5 MB), no vale la pena optimizarlo.
function claveIdempotencia(input: CrearPedidoInput): string {
  const partes = [
    input.clienteId,
    input.productoId,
    input.categoriaId,
    input.fechaDeseada?.toISOString() ?? 'sin-fecha',
    input.descripcion.trim(),
    input.dimensionValor,
    input.esDimensionPersonalizada,
    input.cantidad,
    input.colores.trim(),
    input.materiales.trim(),
    input.telefono,
    input.entregaMetodo,
    input.entregaDetalle.trim(),
    input.archivos.map((archivo) => createHash('sha256').update(archivo.buffer).digest('hex')),
  ]
  return createHash('sha256').update(JSON.stringify(partes)).digest('hex')
}

// un pedido cancelado deja de contar como duplicado y se puede volver a enviar sin esperar: el estado y la reserva
// se confirman juntos o ninguno. connection.transaction y no session.withTransaction: si reintenta, devuelve el
// documento a como estaba para que el save vuelva a escribirlo
async function guardarCancelacion(pedido: HydratedDocument<IPedido>) {
  await mongoose.connection.transaction(async (session) => {
    await pedido.save({ session })
    await IdempotenciaPedido.deleteMany({ pedido: pedido._id }, { session })
  })
}

// el formulario del taller no maneja segundos: reenviar la fecha guardada no es cambiarla
const mismoMinuto = (a: Date, b: Date | null | undefined) =>
  !!b && Math.floor(a.getTime() / 60_000) === Math.floor(b.getTime() / 60_000)

function esClaveDuplicada(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000
}

interface CrearPedidoInput {
  clienteId: string
  productoId: string
  categoriaId: string
  descripcion: string
  dimensionValor: number
  esDimensionPersonalizada: boolean
  cantidad: number
  colores: string
  materiales: string
  fechaDeseada: Date | null
  telefono: string
  entregaMetodo: MetodoEntrega
  entregaDetalle: string
  archivos: Express.Multer.File[]
}

/**
 * Corta si la cuenta ya llego al tope de pedidos sin confirmar y el taller nunca le confirmo ninguno.
 * La exencion no se pierde si ese pedido se cancela despues: cuenta tambien el historial de estados.
 * @param session - La transaccion en curso; sin ella la respuesta es orientativa y puede quedar vieja.
 * @throws AppError(409) si no queda cupo.
 */
async function exigirCupo(clienteId: string, session: ClientSession | null = null): Promise<void> {
  const desde = new Date(Date.now() - HORAS_QUE_CUENTA_UN_CANCELADO * 3_600_000)
  const pendientes = await Pedido.countDocuments({
    cliente: { $eq: clienteId },
    $or: [{ estado: { $in: ESTADOS_SIN_CONFIRMAR } }, { estado: 'cancelado', fechaSolicitud: { $gte: desde } }],
  }).session(session)
  if (pendientes < PEDIDOS_PENDIENTES_MAXIMOS) return
  const conocido = await Pedido.exists({
    cliente: { $eq: clienteId },
    // el estado actual cubre pedidos sin historial completo; el historial, los cancelados despues de confirmar
    $or: [{ estado: { $in: ESTADOS_DE_CLIENTE_CONOCIDO } }, { 'historialEstados.estadoNuevo': 'confirmado' }],
  }).session(session)
  if (!conocido) throw new AppError(409, MENSAJE_PEDIDOS_PENDIENTES)
}

/**
 * Crea un pedido nuevo con sus imagenes de referencia, protegido contra duplicados.
 * @param input - Datos del formulario de pedido, incluidos los archivos ya validados por uploadImagen.
 * @returns El documento del pedido recien creado.
 * @throws AppError(400) si la categoria o el producto no existen o estan inactivos, si el producto es de otra
 *         categoria o si a la solicitud le falta algo (ver faltantesDeSolicitud).
 * @throws AppError(401) si la cuenta ya no existe.
 * @throws AppError(409) si la cuenta no tiene cupo para mas pedidos sin confirmar (ver exigirCupo).
 * @throws AppError(409) si el mismo pedido (mismo cliente, especificacion y archivos) ya se recibio
 *         en los ultimos 60 s - ver claveIdempotencia.
 */
export async function crearPedido(input: CrearPedidoInput) {
  // no se puede pedir sobre una categoria borrada ni pausada - evita pedidos huerfanos de algo que ya no se vende
  const categoria = await Categoria.findOne({ _id: { $eq: input.categoriaId } })
  if (!categoria || !categoria.activo) {
    throw new AppError(400, 'Categoría no encontrada o inactiva')
  }

  // sin esto dos pedidos de productos distintos en la misma categoria quedan indistinguibles para el admin
  const producto = await Producto.findOne({ _id: { $eq: input.productoId } })
  // la categoria llega del cliente: sin comparar, un pedido tomaba la familia (y sus requisitos) de otra categoria
  if (!producto || !producto.activo || !producto.categoria.equals(categoria._id)) {
    throw new AppError(400, 'Producto no encontrado o inactivo')
  }
  // una medida fuera de las de la categoria es personalizada aunque el envio diga que no: exige confirmacion del taller
  const esDimensionPersonalizada =
    input.esDimensionPersonalizada || !categoria.dimensionesBase.some((d) => d.valor === input.dimensionValor)

  // antes de subir nada a Cloudinary: una solicitud incompleta no debe gastar subidas
  const faltan = faltantesDeSolicitud({
    familia: categoria.familia,
    fechaDeseada: input.fechaDeseada,
    cantidadReferencias: input.archivos.length,
    cantidad: input.cantidad,
    cantidadMinima: cantidadMinimaDe(producto.precio?.escalas ?? []),
  })
  if (faltan.length > 0) throw new AppError(400, faltan.join(' '))

  // el nombre viaja como snapshot en el pedido; sin cuenta no hay a quien escribirle ni de quien es el pedido
  const cliente = await Usuario.findOne({ _id: { $eq: input.clienteId } }).select('nombre').lean()
  if (!cliente) {
    throw new AppError(401, 'No encontramos tu cuenta. Vuelve a ingresar e inténtalo de nuevo.')
  }

  const clave = claveIdempotencia({ ...input, esDimensionPersonalizada })

  // chequeo barato fuera de la transaccion: corta el reintento secuencial antes de gastar subidas a Cloudinary.
  // no es la garantia - dos requests simultaneos pasan este punto juntos, eso lo resuelve la transaccion de abajo
  const reservaVigente = await IdempotenciaPedido.exists({ _id: clave, expiraEn: { $gt: new Date() } })
  if (reservaVigente) throw new AppError(409, MENSAJE_PEDIDO_DUPLICADO)

  // va despues del duplicado (un reintento recibe su propio aviso) y antes de gastar subidas. Como el de arriba, no es
  // la garantia: eso lo repite la transaccion
  try {
    await exigirCupo(input.clienteId)
  } catch (err) {
    // el gemelo de este envio pudo guardarse entre la reserva consultada arriba y el conteo, y llenar el cupo
    if (await IdempotenciaPedido.exists({ _id: clave, expiraEn: { $gt: new Date() } })) {
      throw new AppError(409, MENSAJE_PEDIDO_DUPLICADO)
    }
    throw err
  }

  // [DECISION] las subidas van antes y fuera de la transaccion - una transaccion abierta durante I/O externo
  // arriesga el limite de 60s de Mongo. Tradeoff: el perdedor de una carrera simultanea sube igual sus imagenes;
  // se limpian en el catch de abajo apenas se confirma que perdio, asi que quedan huerfanas solo el tiempo
  // que dura esa subida, no indefinidamente.
  interface ImagenSubida {
    nombreOriginal: string
    mimeType: TipoImagen
    tamano: number
    url: string
    publicId: string
  }

  // [DECISION] allSettled y no Promise.all - con all, si una de varias subidas paralelas falla, las que
  // si terminaron quedan sin ninguna referencia (la asignacion completa nunca sucede) y jamas se limpian.
  // Con allSettled se sabe cuales terminaron para poder borrarlas antes de propagar el error.
  const resultadosSubida = await Promise.allSettled<ImagenSubida>(
    input.archivos.map(async (file) => {
      const { url, publicId } = await subirImagen(file.buffer)
      // upload.ts ya verifico tipo y firma
      return { nombreOriginal: file.originalname.slice(0, 120), mimeType: file.mimetype as TipoImagen, tamano: file.size, url, publicId }
    }),
  )
  const subidasExitosas = resultadosSubida
    .filter((r): r is PromiseFulfilledResult<ImagenSubida> => r.status === 'fulfilled')
    .map((r) => r.value)
  const subidaFallida = resultadosSubida.find((r): r is PromiseRejectedResult => r.status === 'rejected')
  if (subidaFallida) {
    await Promise.allSettled(subidasExitosas.map((img) => eliminarImagen(img.publicId)))
    throw subidaFallida.reason
  }
  const imagenesReferencia = subidasExitosas

  // [DECISION] withTransaction en vez de startTransaction/commit a mano - reintenta solo ante
  // TransientTransactionError, que es justo lo que recibe el perdedor de dos inserts simultaneos de la misma
  // clave; en el reintento ve la reserva ya confirmada y cae en E11000 -> 409. Requiere replica set (Atlas M0 lo es).
  const session = await mongoose.startSession()
  let pedidoId: Types.ObjectId | undefined
  try {
    await session.withTransaction(async () => {
      // primera escritura de la transaccion: dos envios de la misma cuenta chocan aqui, withTransaction reintenta al
      // perdedor y su conteo ya incluye el pedido del otro. Contar e insertar a secas no escribe nada en comun
      await Usuario.updateOne({ _id: { $eq: input.clienteId } }, { $inc: { turnoPedidos: 1 } }, { session })
      const ahora = new Date()
      // reserva vencida que el monitor TTL todavia no borro: se libera aqui, dentro de la misma transaccion
      await IdempotenciaPedido.deleteOne({ _id: clave, expiraEn: { $lte: ahora } }, { session })
      pedidoId = new Types.ObjectId()
      await IdempotenciaPedido.create(
        [{ _id: clave, pedido: pedidoId, expiraEn: new Date(ahora.getTime() + VENTANA_IDEMPOTENCIA_MS) }],
        { session },
      )
      // despues de la reserva: un envio repetido recibe el aviso de duplicado y no el del tope
      await exigirCupo(input.clienteId, session)
      await Pedido.create(
        [armarPedido(pedidoId, { ...input, esDimensionPersonalizada }, producto, categoria, cliente, imagenesReferencia)],
        { session },
      )
    })
  } catch (err) {
    // [DECISION] withTransaction puede lanzar por UnknownTransactionCommitResult aunque el commit haya
    // quedado aplicado en el servidor (ambiguedad de red justo despues de confirmar). Antes de asumir que
    // el pedido no se creo y borrar sus imagenes, verificamos el estado real en vez de confiar en la excepcion.
    if (pedidoId) {
      const pedidoQuizasCreado = await Pedido.findById(pedidoId)
      if (pedidoQuizasCreado) return pedidoQuizasCreado
    }
    // la transaccion no se confirmo, sea por clave duplicada o cualquier otra causa (validacion,
    // TransientTransactionError agotado, fallo de commit) - las imagenes ya subidas quedan sin
    // pedido que las referencie. allSettled a proposito: si Cloudinary falla ahora, igual
    // propagamos el error original de la transaccion, no lo tapamos con uno de limpieza
    await Promise.allSettled(imagenesReferencia.map((img) => eliminarImagen(img.publicId)))
    if (esClaveDuplicada(err)) throw new AppError(409, MENSAJE_PEDIDO_DUPLICADO)
    throw err
  } finally {
    await session.endSession()
  }

  // fuera del try/catch de la transaccion a proposito - si esta consulta falla, el pedido ya se
  // confirmo y sus imagenes SI le pertenecen, no hay que limpiarlas como si hubiera perdido
  const pedido = await Pedido.findById(pedidoId)
  if (!pedido) throw new Error('Pedido confirmado en la transaccion pero no encontrado')
  return pedido
}

/**
 * Arma el documento de pedido a partir del input validado y los snapshots de producto/categoria.
 * No toca la base de datos - solo construye el objeto que crearPedido persiste dentro de la transaccion.
 */
function armarPedido(
  pedidoId: Types.ObjectId,
  input: CrearPedidoInput,
  producto: { _id: Types.ObjectId; nombre: string },
  categoria: { _id: Types.ObjectId; nombre: string; familia: Familia },
  cliente: { nombre: string },
  imagenesReferencia: { nombreOriginal: string; mimeType: TipoImagen; tamano: number; url: string; publicId: string }[],
) {
  return {
    _id: pedidoId,
    cliente: input.clienteId,
    // snapshot de producto y categoria al momento del pedido - si luego cambian nombre o se desactivan,
    // el historico de este pedido no se altera (ver IProductoEmbebido/ICategoriaEmbebida en el modelo)
    producto: {
      _id: producto._id,
      nombre: producto.nombre,
    },
    categoria: {
      _id: categoria._id,
      nombre: categoria.nombre,
      familia: categoria.familia,
    },
    descripcion: input.descripcion,
    dimensiones: {
      valor: input.dimensionValor,
      unidad: 'cm' as const,
      esDimensionPersonalizada: input.esDimensionPersonalizada,
    },
    cantidad: input.cantidad,
    colores: input.colores,
    materiales: input.materiales,
    imagenesReferencia,
    estado: 'recibido' as const,
    contacto: { nombre: cliente.nombre, telefono: input.telefono },
    entrega: { metodo: input.entregaMetodo, detalle: input.entregaDetalle.trim() },
    fechaDeseada: input.fechaDeseada,
    fechaEntrega: null,
    pago: null,
    contactadoEn: null,
    // arranca su propio historial desde el momento cero, el cliente es el "actor" de este primer paso
    historialEstados: [
      {
        estadoAnterior: null,
        estadoNuevo: 'recibido' as const,
        fecha: new Date(),
        actor: new Types.ObjectId(input.clienteId),
      },
    ],
  }
}

// ─── Consultas del cliente ──────────────────────────────────────────────────

// el cliente ve su propio historial, pero no quien lo movio - actor es dato interno del taller
const PROYECCION_SIN_ACTOR = { 'historialEstados.actor': 0 }

export async function getMisPedidos(clienteId: string) {
  return Pedido.find({ cliente: { $eq: clienteId } }, PROYECCION_SIN_ACTOR).sort({ fechaSolicitud: -1 }).lean()
}

// el filtro por clienteId no es solo prolijidad: es lo unico que impide que un cliente lea el pedido de otro
export async function getPedidoById(pedidoId: string, clienteId: string) {
  const pedido = await Pedido.findOne({ _id: { $eq: pedidoId }, cliente: { $eq: clienteId } }, PROYECCION_SIN_ACTOR).lean()
  if (!pedido) throw new AppError(404, 'Pedido no encontrado')
  return pedido
}

// ─── Panel de taller (admin) ────────────────────────────────────────────────

// [DECISION] tabla de transiciones y no el orden del enum - cancelado sale de tres estados distintos y no es
// "el siguiente" de ninguno. Producir es un compromiso: desde en_produccion ya no se cancela por aqui.
const TRANSICIONES: Record<EstadoPedido, readonly EstadoPedido[]> = {
  recibido: ['en_revision', 'cancelado'],
  en_revision: ['confirmado', 'cancelado'],
  confirmado: ['en_produccion', 'cancelado'],
  en_produccion: ['listo_para_entrega'],
  listo_para_entrega: ['entregado'],
  entregado: [],
  cancelado: [],
}

// mismos nombres que ETIQUETAS_ESTADO del cliente
const NOMBRES_ESTADO: Record<EstadoPedido, string> = {
  recibido: 'Recibido',
  en_revision: 'En revisión',
  confirmado: 'Confirmado',
  en_produccion: 'En producción',
  listo_para_entrega: 'Listo para entrega',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
}

const LIMITE_MAXIMO_ADMIN = 100
const ESTADOS_CERRADOS: readonly EstadoPedido[] = ['entregado', 'cancelado']

/** 'activos' son los que aun piden trabajo; 'cerrados', los entregados y cancelados. */
export type GrupoPedidos = 'activos' | 'cerrados'

const FILTRO_POR_GRUPO = {
  activos: { estado: { $nin: ESTADOS_CERRADOS } },
  cerrados: { estado: { $in: ESTADOS_CERRADOS } },
}

/**
 * Lista pedidos del panel de taller con paginación.
 * @param limite - Pedidos por página. Default 50, máximo 100. Valores fuera de rango se sanitizan.
 *   No aplica a los activos, que llegan completos.
 * @param pagina - Página a devolver (base 1). Default 1. Valores menores a 1 se tratan como 1.
 * @param grupo - Acota a activos o cerrados. Sin él, todos.
 * @returns Array de pedidos ordenados por fechaSolicitud desc, _id desc como desempate.
 */
// sin filtro de cliente: esta vista es solo para el rol administrador (ver requireRol en las rutas)
export async function getAllPedidos(limite = 50, pagina = 1, grupo?: GrupoPedidos) {
  const limiteSanitizado = Math.min(Math.max(1, limite), LIMITE_MAXIMO_ADMIN)
  const paginaSanitizada = Math.max(1, pagina)
  const consulta = Pedido.find(grupo ? FILTRO_POR_GRUPO[grupo] : {})
    // _id como desempate: dos pedidos con la misma fechaSolicitud mantienen orden total y estable entre páginas
    .sort({ fechaSolicitud: -1, _id: -1 })
    .populate('cliente', 'email')
  // los activos van en una sola lectura: paginados, uno que se cierra entre dos paginas corre a los demas y deja
  // alguno sin cargar. Son los que el taller tiene entre manos, no crecen como el historico
  if (grupo !== 'activos') consulta.skip((paginaSanitizada - 1) * limiteSanitizado).limit(limiteSanitizado)
  return consulta.lean()
}

export interface CambiosAcuerdo {
  // null quita el precio
  total?: number | null
  // null es valida: "todavia no sabemos cuando" es un estado legitimo, no un error
  fechaEntrega?: Date | null
  entrega?: { metodo: MetodoEntrega; detalle: string }
  pago?: { monto: number; medio: MedioPago } | null
  // con pago null: solo se quita si sigue siendo este
  pagoAnterior?: { monto: number; medio: MedioPago }
}


/**
 * Registra lo que TaJu y el cliente acordaron por fuera: fecha, entrega y anticipo.
 * @param cambios - Solo se tocan los campos presentes; `fechaEntrega: null` la borra.
 * @throws AppError(404) si el pedido no existe; AppError(409) si ya esta entregado o cancelado.
 */
export async function registrarAcuerdo(pedidoId: string, cambios: CambiosAcuerdo) {
  const pedido = await Pedido.findOne({ _id: { $eq: pedidoId } })
  if (!pedido) throw new AppError(404, 'Pedido no encontrado')
  if (ESTADOS_CERRADOS.includes(pedido.estado)) {
    throw new AppError(409, 'Este pedido ya está cerrado y no admite cambios')
  }

  // solo se revisa una fecha nueva: un pedido ya vencido tiene que seguir editable
  if (cambios.fechaEntrega && !mismoMinuto(cambios.fechaEntrega, pedido.fechaEntrega)) {
    const ahora = new Date()
    if (cambios.fechaEntrega < ahora) throw new AppError(400, 'La fecha acordada ya pasó.')
    if (cambios.fechaEntrega >= limiteDeFecha(ahora)) throw new AppError(400, 'La fecha acordada no puede pasar de un año.')
  }
  if (cambios.fechaEntrega !== undefined) {
    // reenviar el mismo instante no convierte un dia sin hora en una hora prometida
    if (!cambios.fechaEntrega || !mismoMinuto(cambios.fechaEntrega, pedido.fechaEntrega)) pedido.fechaSinHora = false
    pedido.fechaEntrega = cambios.fechaEntrega
  }
  if (cambios.entrega) pedido.entrega = cambios.entrega
  // el anticipo lleva su propia fecha de registro: la plataforma deja constancia, no mueve dinero
  if (cambios.pago) pedido.pago = { ...cambios.pago, registradoEn: new Date() }
  else if (cambios.pago === null) {
    // produccion exigio el anticipo: desde ahi se corrige el monto, pero no se quita
    if (pedido.estado === 'en_produccion' || pedido.estado === 'listo_para_entrega') {
      throw new AppError(409, 'Este pedido ya está en producción: el anticipo se puede corregir, pero no quitar.')
    }
    const visto = cambios.pagoAnterior
    if (pedido.pago && visto && (pedido.pago.monto !== visto.monto || pedido.pago.medio !== visto.medio)) {
      throw new AppError(409, 'El anticipo cambió mientras editabas. Recarga la página para ver el actual.')
    }
    pedido.pago = null
  }

  // desde confirmado lo exigido para confirmar tiene que seguir en pie: sin esto un acuerdo posterior
  // podia dejar un pedido en produccion sin fecha o sin direccion. Se lanza antes del save, no queda nada escrito
  const comprometido =
    pedido.estado !== 'cancelado' && FLUJO_PEDIDO.indexOf(pedido.estado) >= FLUJO_PEDIDO.indexOf('confirmado')
  if (comprometido) {
    const faltan = faltantesParaAvanzar(pedido, 'confirmado')
    if (faltan.length > 0) {
      throw new AppError(409, `Este pedido ya está "${pedido.estado}" y no puede quedar sin: ${faltan.join(', ')}.`)
    }
  }

  if (cambios.total !== undefined) pedido.total = cambios.total
  if (cambios.total !== undefined || cambios.pago) exigirAnticipoDentroDelTotal(pedido)

  await pedido.save()
  // populate('cliente', 'email').lean() para igualar el contrato de retorno de updateEstado
  return Pedido.findById(pedido._id).populate('cliente', 'email').lean()
}

/**
 * Marca que el taller ya le escribio al cliente. Desde `recibido` avanza a `en_revision` en el mismo gesto.
 * Idempotente: una segunda llamada no mueve la marca (el plazo de contacto se mide desde la primera).
 * @throws AppError(404) si no existe; AppError(409) si ya esta entregado o cancelado.
 */
export async function marcarContactado(pedidoId: string, actorId: string) {
  const pedido = await Pedido.findOne({ _id: { $eq: pedidoId } })
  if (!pedido) throw new AppError(404, 'Pedido no encontrado')
  if (ESTADOS_CERRADOS.includes(pedido.estado)) throw new AppError(409, 'Este pedido ya está cerrado')

  if (!pedido.contactadoEn) {
    pedido.contactadoEn = new Date()
    if (pedido.estado === 'recibido') {
      pedido.historialEstados.push({
        estadoAnterior: 'recibido',
        estadoNuevo: 'en_revision',
        fecha: pedido.contactadoEn,
        actor: new Types.ObjectId(actorId),
      })
      pedido.estado = 'en_revision'
    }
  }

  await pedido.save()
  return Pedido.findById(pedido._id).populate('cliente', 'email').lean()
}

const ESTADOS_CANCELABLES_POR_CLIENTE = ESTADOS_SIN_CONFIRMAR

/**
 * El cliente cancela su propia solicitud mientras el taller todavia no la confirma.
 * @throws AppError(404) si no existe o es de otro cliente (no se distingue a proposito);
 *         AppError(409) si ya esta confirmada o mas adelante: eso se habla por WhatsApp.
 */
export async function cancelarMiPedido(pedidoId: string, clienteId: string) {
  const pedido = await Pedido.findOne({ _id: { $eq: pedidoId }, cliente: { $eq: clienteId } })
  if (!pedido) throw new AppError(404, 'Pedido no encontrado')

  // doble clic o reintento de red: ya esta cancelado, no hay nada mas que hacer ni un segundo historial
  if (pedido.estado === 'cancelado') return Pedido.findById(pedido._id, PROYECCION_SIN_ACTOR).lean()

  if (!ESTADOS_CANCELABLES_POR_CLIENTE.includes(pedido.estado)) {
    throw new AppError(409, 'Tu pedido ya está confirmado. Escríbenos por WhatsApp y lo revisamos contigo.')
  }

  // con dinero de por medio la cancelacion se habla con el taller
  if (pedido.pago) {
    throw new AppError(409, 'Ya registramos tu anticipo. Escríbenos por WhatsApp y lo revisamos contigo.')
  }

  const estadoAnterior = pedido.estado
  pedido.estado = 'cancelado'
  pedido.historialEstados.push({
    estadoAnterior,
    estadoNuevo: 'cancelado',
    fecha: new Date(),
    actor: new Types.ObjectId(clienteId),
  })
  await guardarCancelacion(pedido)
  return Pedido.findById(pedido._id, PROYECCION_SIN_ACTOR).lean()
}

/**
 * Lo que todavia no esta registrado para dar el paso a `destino`. Vacio significa que se puede avanzar.
 * [DECISION] confirmado = compromiso (hablamos, hay fecha y lugar); en_produccion exige anticipo. Sin esto
 * el taller trabaja sin saber cuando ni a quien entrega, ni si le pagan.
 */
export function faltantesParaAvanzar(
  pedido: Pick<IPedido, 'contactadoEn' | 'fechaEntrega' | 'entrega' | 'pago'>,
  destino: EstadoPedido,
  cuentaAbierta = false,
): string[] {
  const faltan: string[] = []
  if (destino === 'confirmado') {
    if (!pedido.contactadoEn) faltan.push('marcar que ya hablaste con el cliente')
    if (!pedido.fechaEntrega) faltan.push('la fecha de entrega acordada')
    // ?. por pedidos legados guardados antes de que existiera entrega: sin esto la compuerta da 500 y no 409
    if (pedido.entrega?.metodo === 'domicilio' && !pedido.entrega.detalle?.trim()) {
      faltan.push('la dirección de entrega')
    }
  }
  if (destino === 'en_produccion' && !pedido.pago && !cuentaAbierta) faltan.push('el anticipo')
  return faltan
}

// confirmarDimensionPersonalizada: el admin lo manda explicito en el mismo request que avanza a en_produccion -
// no hay endpoint separado porque la confirmacion no tiene sentido fuera de esa transicion puntual
export async function updateEstado(
  pedidoId: string,
  nuevoEstado: EstadoPedido,
  actorId: string,
  confirmarDimensionPersonalizada = false,
) {
  const pedido = await Pedido.findOne({ _id: { $eq: pedidoId } })
  if (!pedido) throw new AppError(404, 'Pedido no encontrado')

  // solo se avanza un paso a la vez o se cancela; nada de saltarse "en_produccion" ni retroceder
  if (!TRANSICIONES[pedido.estado as EstadoPedido].includes(nuevoEstado)) {
    throw new AppError(409, `Este pedido cambió y ahora está "${NOMBRES_ESTADO[pedido.estado]}". Revisa la fila actualizada.`)
  }

  const cuentaAbierta = nuevoEstado === 'en_produccion' && (await tieneCuentaAbierta(pedido.contacto?.telefono))
  const faltan = faltantesParaAvanzar(pedido, nuevoEstado, cuentaAbierta)
  // solo al confirmar: un pedido ya confirmado que se vence tiene que seguir editable y avanzar
  if (nuevoEstado === 'confirmado' && pedido.fechaEntrega && pedido.fechaEntrega < new Date()) {
    faltan.push('una fecha de entrega que no haya pasado')
  }
  if (faltan.length > 0) {
    throw new AppError(409, `Antes de pasar a "${nuevoEstado}" falta registrar: ${faltan.join(', ')}.`)
  }

  // dimension personalizada exige confirmacion manual del admin antes de entrar a produccion
  if (nuevoEstado === 'en_produccion' && pedido.dimensiones?.esDimensionPersonalizada) {
    if (!pedido.confirmacionDimensionPersonalizada && !confirmarDimensionPersonalizada) {
      throw new AppError(
        409,
        'Este pedido tiene una dimensión personalizada y necesita tu confirmación antes de pasar a producción',
      )
    }
    pedido.confirmacionDimensionPersonalizada = true
  }

  // el push queda en el mismo .save() que el cambio de estado - no hay ventana donde uno se guarde sin el otro
  const estadoAnterior = pedido.estado
  pedido.estado = nuevoEstado
  pedido.historialEstados.push({
    estadoAnterior,
    estadoNuevo: nuevoEstado,
    fecha: new Date(),
    actor: new Types.ObjectId(actorId),
  })

  if (nuevoEstado === 'cancelado') await guardarCancelacion(pedido)
  else await pedido.save()
  return Pedido.findById(pedido._id).populate('cliente', 'email').lean()
}
