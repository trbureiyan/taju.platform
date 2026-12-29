import type { Request, Response } from 'express'
import { z } from 'zod'
import * as pedidosService from './pedidos.service.js'
import * as tallerService from './pedidos.taller.service.js'
import { fijarCuentaAbierta, marcarCuentas } from './pedidos.cuentas.service.js'
import { ESTADOS_PEDIDO, MEDIOS_PAGO, METODOS_ENTREGA, ORIGENES_TALLER } from '../../types/index.js'
import { asyncHandler } from '../../lib/errors.js'
import { soloVisible } from '../../lib/texto.js'
import { MONTO_MAXIMO } from '../../lib/validacion.js'
import { CANTIDAD_MAXIMA, MEDIDA_MAXIMA_CM, MENSAJE_CANTIDAD_MAXIMA, MENSAJE_MEDIDA_MAXIMA } from './pedidos.requisitos.js'

// vacio tambien es lo que solo tiene caracteres invisibles
const textoObligatorio = (mensaje: string) => z.string().trim().refine((t) => soloVisible(t).length > 0, mensaje)
const direccion = z.string().trim().transform((t) => (soloVisible(t) ? t : ''))

// Number() tambien lee "0x10" y "1e3": solo pasan digitos, y en la medida hasta un decimal (un milimetro)
const numeroEscrito = (patron: RegExp) =>
  z.preprocess((v) => (typeof v === 'string' && !patron.test(v.trim()) ? Number.NaN : v), z.coerce.number())

// ─── Cliente ──────────────────────────────────────────────────────────────────

// multipart/form-data manda todo como string - z.coerce.boolean() usa Boolean(valor) y por eso
// 'false' (string no vacio) da true. z.enum sobre los dos literales exactos evita esa trampa
const booleanoTexto = z.enum(['true', 'false']).transform((v) => v === 'true')

const crearPedidoSchema = z.object({
  productoId: z.string().min(1, 'Producto requerido'),
  categoriaId: z.string().min(1, 'Categoría requerida'),
  descripcion: textoObligatorio('Cuéntanos qué necesitas. Con eso podemos cotizarlo.')
    .max(500, 'La descripción admite hasta 500 caracteres. Deja lo esencial y el resto lo hablamos por WhatsApp.'),
  dimensionValor: numeroEscrito(/^\d+(\.\d)?$/).pipe(
    z.number().positive('El valor de dimensión debe ser mayor a 0').max(MEDIDA_MAXIMA_CM, MENSAJE_MEDIDA_MAXIMA),
  ),
  esDimensionPersonalizada: booleanoTexto,
  cantidad: numeroEscrito(/^\d+$/).pipe(
    z.number().int().min(1, 'La cantidad mínima es 1').max(CANTIDAD_MAXIMA, MENSAJE_CANTIDAD_MAXIMA),
  ),
  colores: textoObligatorio('Indica los colores que quieres').max(200, 'Los colores admiten hasta 200 caracteres.'),
  materiales: textoObligatorio('Indica el material o para qué lo usarás').max(200, 'El material admite hasta 200 caracteres.'),
  telefono: z
    .string()
    .trim()
    .regex(/^3\d{9}$/, 'Escribe tu celular de 10 dígitos, empieza en 3. Es el número por el que te escribimos.'),
  entregaMetodo: z.enum(METODOS_ENTREGA, {
    error: 'No sabemos cómo quieres recibir tu pedido. Elige si lo vas a recoger en el taller o te lo llevamos a domicilio.',
  }),
  entregaDetalle: direccion
    .pipe(z.string().max(200, 'La dirección admite hasta 200 caracteres. Deja la calle, el número y el barrio; el resto lo hablamos por WhatsApp.'))
    .default(''),
  // nullable a proposito: la exigencia de fecha la decide pedidos.requisitos.ts segun la familia
  fechaDeseada: z.string().datetime({ offset: true }).nullable().default(null),
})

export const crearPedido = asyncHandler(async (req: Request, res: Response) => {
  const parsed = crearPedidoSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Datos del pedido inválidos', detalles: z.flattenError(parsed.error) })
    return
  }

  // uploadImagen (.array) ya corrio antes en la ruta; Array.isArray descarta la forma de objeto que multer usa con .fields()
  const archivos = Array.isArray(req.files) ? req.files : []

  // req.usuario! - crearPedido esta detras de requireAuth en la ruta, siempre hay usuario aqui
  const pedido = await pedidosService.crearPedido({
    clienteId: req.usuario!.sub,
    ...parsed.data,
    fechaDeseada: parsed.data.fechaDeseada ? new Date(parsed.data.fechaDeseada) : null,
    archivos,
  })
  res.status(201).json(pedido)
})

export const getMisPedidos = asyncHandler(async (req: Request, res: Response) => {
  const pedidos = await pedidosService.getMisPedidos(req.usuario!.sub)
  res.json(pedidos)
})

export const getPedidoById = asyncHandler(async (req: Request, res: Response) => {
  const pedido = await pedidosService.getPedidoById(req.params.id as string, req.usuario!.sub)
  res.json(pedido)
})

export const cancelarMiPedido = asyncHandler(async (req: Request, res: Response) => {
  const pedido = await pedidosService.cancelarMiPedido(req.params.id as string, req.usuario!.sub)
  res.json(pedido)
})

// ─── Admin ────────────────────────────────────────────────────────────────────

// todo pedido que vuelve al panel dice si su cliente paga despues: la fila se reemplaza con esta respuesta
async function responderPedido(res: Response, pedido: object | null) {
  if (!pedido) {
    res.json(pedido)
    return
  }
  const plano = 'toJSON' in pedido ? (pedido as { toJSON(): object }).toJSON() : pedido
  const [marcado] = await marcarCuentas([plano as { contacto?: { telefono?: string } }])
  res.json(marcado)
}

const cuentaAbiertaSchema = z.object({ activa: z.boolean() })

export const marcarCuentaAbierta = asyncHandler(async (req: Request, res: Response) => {
  const parsed = cuentaAbiertaSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Datos inválidos' })
    return
  }
  res.json(await fijarCuentaAbierta(req.params.id as string, parsed.data.activa, req.usuario!.sub))
})

const acuerdoSchema = z
  .object({
    // nullable: el taller puede borrar la fecha acordada si el cliente la mueve
    fechaEntrega: z.string().datetime({ offset: true }).nullable().optional(),
    entrega: z
      .object({ metodo: z.enum(METODOS_ENTREGA), detalle: direccion.pipe(z.string().max(200)).default('') })
      .optional(),
    // null quita un anticipo mal registrado
    pago: z
      .object({ monto: z.number().int().positive().max(MONTO_MAXIMO), medio: z.enum(MEDIOS_PAGO) })
      .nullable()
      .optional(),
    total: z.number().int().positive().max(MONTO_MAXIMO).nullable().optional(),
    // el anticipo que el taller vio al quitarlo
    pagoAnterior: z.object({ monto: z.number(), medio: z.enum(MEDIOS_PAGO) }).optional(),
  })
  .refine((v) => v.pago !== null || v.pagoAnterior !== undefined, { message: 'Falta el anticipo que se va a quitar' })
  .refine((v) => [v.fechaEntrega, v.entrega, v.pago, v.total].some((x) => x !== undefined), {
    message: 'No hay nada que guardar',
  })

export const registrarAcuerdo = asyncHandler(async (req: Request, res: Response) => {
  const parsed = acuerdoSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Acuerdo inválido', detalles: z.flattenError(parsed.error) })
    return
  }
  const { fechaEntrega, entrega, pago, pagoAnterior, total } = parsed.data
  const pedido = await pedidosService.registrarAcuerdo(req.params.id as string, {
    ...(fechaEntrega !== undefined && { fechaEntrega: fechaEntrega ? new Date(fechaEntrega) : null }),
    ...(entrega && { entrega }),
    ...(pago !== undefined && { pago }),
    ...(pagoAnterior && { pagoAnterior }),
    ...(total !== undefined && { total }),
  })
  await responderPedido(res, pedido)
})

export const marcarContactado = asyncHandler(async (req: Request, res: Response) => {
  const pedido = await pedidosService.marcarContactado(req.params.id as string, req.usuario!.sub)
  await responderPedido(res, pedido)
})

/**
 * GET /api/pedidos — panel de taller (requiere rol administrador).
 * Query params opcionales: ?limite=N (entero positivo, default 50, max 100), ?pagina=N (entero positivo, default 1)
 * y ?grupo=activos|cerrados. Valores no válidos se ignoran y se usan los defaults.
 */
export const getAllPedidos = asyncHandler(async (req: Request, res: Response) => {
  // parseInt rechaza floats y strings con letras; typeof protege contra arrays de query (?limite=1&limite=2)
  const limiteRaw = typeof req.query.limite === 'string' ? parseInt(req.query.limite, 10) : NaN
  const paginaRaw = typeof req.query.pagina === 'string' ? parseInt(req.query.pagina, 10) : NaN
  const limite = Number.isInteger(limiteRaw) && limiteRaw > 0 ? limiteRaw : 50
  const pagina = Number.isInteger(paginaRaw) && paginaRaw > 0 ? paginaRaw : 1
  // (pagina - 1) * limite puede desbordar Number.MAX_SAFE_INTEGER con valores extremos
  if (!Number.isSafeInteger((pagina - 1) * limite)) {
    res.json([])
    return
  }
  const { grupo } = req.query
  const pedidos = await pedidosService.getAllPedidos(
    limite,
    pagina,
    grupo === 'activos' || grupo === 'cerrados' ? grupo : undefined,
  )
  res.json(await marcarCuentas(pedidos))
})

const actualizarEstadoSchema = z.object({
  estado: z.enum(ESTADOS_PEDIDO),
  confirmarDimensionPersonalizada: z.boolean().default(false),
})

export const actualizarEstado = asyncHandler(async (req: Request, res: Response) => {
  const parsed = actualizarEstadoSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Estado inválido', detalles: z.flattenError(parsed.error) })
    return
  }

  const pedido = await pedidosService.updateEstado(
    req.params.id as string,
    parsed.data.estado,
    req.usuario!.sub,
    parsed.data.confirmarDimensionPersonalizada,
  )
  await responderPedido(res, pedido)
})

// ─── Pedidos que anota el taller ──────────────────────────────────────────────

const datosTallerSchema = z.object({
  origen: z.enum(ORIGENES_TALLER),
  nombre: z.string().trim().refine((t) => soloVisible(t).length >= 2, 'Escribe quién pide').max(120),
  telefono: z.string().trim().regex(/^3\d{9}$/, 'El celular tiene 10 dígitos y empieza en 3.'),
  descripcion: textoObligatorio('Escribe qué quiere').max(500),
  // solo el dia: la hora, si se acuerda, se registra despues con el acuerdo
  fecha: z.iso.date().nullable(),
  responsable: direccion.pipe(z.string().max(60)).default(''),
  entrega: z.object({ metodo: z.enum(METODOS_ENTREGA), detalle: direccion.pipe(z.string().max(200)).default('') }),
  pago: z.object({ monto: z.number().int().positive().max(MONTO_MAXIMO), medio: z.enum(MEDIOS_PAGO) }).optional(),
})

// clave: la genera el formulario una vez por pedido; un reintento o un doble Enter la repiten
const anotarSchema = datosTallerSchema.extend({ clave: z.uuid() })

export const anotarPedido = asyncHandler(async (req: Request, res: Response) => {
  const parsed = anotarSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Datos del pedido inválidos', detalles: z.flattenError(parsed.error) })
    return
  }
  const { clave, ...datos } = parsed.data
  const pedido = await tallerService.anotarPedido(datos, clave, req.usuario!.sub)
  await responderPedido(res.status(201), pedido)
})

export const corregirAnotacion = asyncHandler(async (req: Request, res: Response) => {
  const parsed = datosTallerSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Datos del pedido inválidos', detalles: z.flattenError(parsed.error) })
    return
  }
  const pedido = await tallerService.corregirAnotacion(req.params.id as string, parsed.data, req.usuario!.sub)
  await responderPedido(res, pedido)
})

export const getContextoTaller = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await tallerService.getContextoTaller())
})
