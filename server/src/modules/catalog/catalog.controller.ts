import type { Request, Response } from 'express'
import { z } from 'zod'
import * as catalogService from './catalog.service.js'
import { FAMILIAS, type Familia } from '../../types/index.js'
import { asyncHandler } from '../../lib/errors.js'
import { CANTIDAD_MAXIMA, MEDIDA_MAXIMA_CM } from '../pedidos/pedidos.requisitos.js'
import { MENSAJES_VALIDACION, MONTO_MAXIMO, mensajeDeValidacion, nombreObligatorio } from '../../lib/validacion.js'

function esAdmin(req: Request): boolean {
  return req.usuario?.rol === 'administrador'
}

// ─── Categorias ─────────────────────────────────────────────────────────────

const crearCategoriaSchema = z.object({
  nombre: nombreObligatorio,
  descripcion: z.string().max(500).default(''),
  familia: z.enum(FAMILIAS),
  dimensionesBase: z
    .array(z.object({ etiqueta: z.string().trim().min(1).max(60), valor: z
      .number()
      .positive()
      .max(MEDIDA_MAXIMA_CM, MENSAJES_VALIDACION.medidaCategoria)
      // un decimal como maximo: es lo que acepta un pedido, y con mas la tarjeta siempre se rechazaria
      .refine((v) => Math.round(v * 10) / 10 === v, MENSAJES_VALIDACION.medidaCategoria) }))
    .max(20)
    .default([]),
})

const actualizarCategoriaSchema = z
  .object({
    nombre: nombreObligatorio.optional(),
    descripcion: z.string().max(500).optional(),
    activo: z.boolean().optional(),
  })
  .strict()

/**
 * Obtiene la lista de categorías. Permite filtrar por familia en query params.
 * Si no es admin, solo devuelve categorías activas.
 */
export const listarCategorias = asyncHandler(async (req: Request, res: Response) => {
  const familia = req.query.familia as Familia | undefined
  if (familia && !FAMILIAS.includes(familia)) {
    res.status(400).json({ error: 'Familia inválida' })
    return
  }
  const categorias = await catalogService.listarCategorias(familia, esAdmin(req))
  res.json(categorias)
})

/**
 * Obtiene una categoría por su ID.
 * Si no es admin y la categoría está inactiva, devuelve 404.
 */
export const obtenerCategoria = asyncHandler(async (req: Request, res: Response) => {
  const categoria = await catalogService.obtenerCategoria(req.params.id as string, esAdmin(req))
  res.json(categoria)
})

/**
 * Crea una nueva categoría.
 */
export const crearCategoria = asyncHandler(async (req: Request, res: Response) => {
  const parsed = crearCategoriaSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: mensajeDeValidacion(parsed.error), detalle: z.flattenError(parsed.error) })
    return
  }
  const categoria = await catalogService.crearCategoria(parsed.data)
  res.status(201).json(categoria)
})

/**
 * Actualiza los datos de una categoría. No permite cambiar la familia.
 */
export const actualizarCategoria = asyncHandler(async (req: Request, res: Response) => {
  const parsed = actualizarCategoriaSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: mensajeDeValidacion(parsed.error), detalle: z.flattenError(parsed.error) })
    return
  }
  const categoria = await catalogService.actualizarCategoria(req.params.id as string, parsed.data)
  res.json(categoria)
})

// ─── Productos ───────────────────────────────────────────────────────────────

// pesos sin decimales: la web no los muestra, y un producto de $0 no tiene sentido
const pesos = z
  .number()
  .int(MENSAJES_VALIDACION.precio)
  .positive(MENSAJES_VALIDACION.precio)
  .max(MONTO_MAXIMO, MENSAJES_VALIDACION.precioMaximo)

const escalaPrecioSchema = z.object({
  cantidadMinima: z.number().int().positive().max(CANTIDAD_MAXIMA, MENSAJES_VALIDACION.escalaImposible),
  precioUnitario: pesos,
})

const precioSchema = z.object({
  unitario: pesos.nullable().default(null),
  escalas: z
    .array(escalaPrecioSchema)
    .refine((e) => new Set(e.map((x) => x.cantidadMinima)).size === e.length, MENSAJES_VALIDACION.escalasRepetidas)
    .default([]),
})

// claves que Mongoose no admite en un Map (checkValidKey en mongoose/lib/types/map.js): con punto, que empiecen
// por $ o reservadas. Sin esto el guardado respondia 500 o las descartaba sin avisar
const CLAVES_RESERVADAS = new Set(['__proto__', 'constructor', 'prototype'])
const claveValida = (k: string) => !k.includes('.') && !k.startsWith('$') && !CLAVES_RESERVADAS.has(k)

// se revisan antes de z.record, que descarta __proto__ en silencio
const especificacionesSchema = z
  .unknown()
  .refine((r) => typeof r !== 'object' || r === null || Object.keys(r).every(claveValida), MENSAJES_VALIDACION.especificacion)
  .pipe(z.record(z.string(), z.string()))
  .refine(
    (r) => {
      const pares = Object.entries(r)
      return pares.length <= 30 && pares.every(([k, v]) => k.length <= 60 && v.length <= 200)
    },
    MENSAJES_VALIDACION.especificacionLarga,
  )

// al crear, imagenes llega como array de urls ya subidas. Despues solo se cambian por /productos/:id/fotos
const crearProductoSchema = z.object({
  nombre: nombreObligatorio,
  descripcionTecnica: z.string().max(1000).default(''),
  categoria: z.string().regex(/^[a-f\d]{24}$/i),
  imagenes: z.array(z.url({ protocol: /^https$/, error: MENSAJES_VALIDACION.imagenInvalida })).max(catalogService.MAX_FOTOS_PRODUCTO, catalogService.MENSAJE_MAX_FOTOS).default([]),
  especificacionesTecnicas: especificacionesSchema.default({}),
  precio: precioSchema.default({ unitario: null, escalas: [] }),
})

const actualizarProductoSchema = z
  .object({
    nombre: nombreObligatorio.optional(),
    descripcionTecnica: z.string().max(1000).optional(),
    especificacionesTecnicas: especificacionesSchema.optional(),
    precio: precioSchema.optional(),
    // el precio que mostro el formulario al abrir: si ya no es el guardado, otra persona lo cambio
    precioAnterior: z
      .object({
        unitario: z.number().nullable().optional(),
        escalas: z
          .array(z.object({ cantidadMinima: z.number().nullable().optional(), precioUnitario: z.number().nullable().optional() }))
          .optional(),
      })
      .optional(),
    colorLamina: z.string().regex(/^#[0-9a-f]{6}$/i, MENSAJES_VALIDACION.colorInvalido).nullable().optional(),
    // la foto principal sobre la que se eligio el color (null = sin fotos): si ya es otra, el color no se guarda
    fotoPrincipal: z.string().nullable().optional(),
    activo: z.boolean().optional(),
  })
  .strict()
  .refine((d) => d.colorLamina === undefined || d.fotoPrincipal !== undefined, MENSAJES_VALIDACION.colorSinFoto)

/**
 * Obtiene la lista de productos. Permite filtrar por familia o por categoría en query params.
 * Si no es admin, solo devuelve productos activos y oculta los que pertenecen a categorías inactivas.
 */
export const listarProductos = asyncHandler(async (req: Request, res: Response) => {
  const familia = req.query.familia as Familia | undefined
  const rawCategoria = req.query.categoria
  // un id mal formado llegaba hasta Mongoose y la lista de administrador respondia 500
  if (rawCategoria !== undefined && (typeof rawCategoria !== 'string' || !/^([a-f\d]{24})?$/i.test(rawCategoria))) {
    res.status(400).json({ error: 'Formato de categoría inválido' })
    return
  }
  const categoriaId = rawCategoria as string | undefined

  if (familia && !FAMILIAS.includes(familia)) {
    res.status(400).json({ error: 'Familia inválida' })
    return
  }
  const productos = await catalogService.listarProductos(familia, categoriaId, esAdmin(req))
  res.json(productos)
})

/**
 * Obtiene un producto por su ID, incluyendo los datos poblados de su categoría.
 * Si no es admin y el producto o su categoría están inactivos, devuelve 404.
 */
export const obtenerProducto = asyncHandler(async (req: Request, res: Response) => {
  const producto = await catalogService.obtenerProducto(req.params.id as string, esAdmin(req))
  res.json(producto)
})

/**
 * Crea un nuevo producto.
 */
export const crearProducto = asyncHandler(async (req: Request, res: Response) => {
  const parsed = crearProductoSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: mensajeDeValidacion(parsed.error), detalle: z.flattenError(parsed.error) })
    return
  }
  const producto = await catalogService.crearProducto(parsed.data)
  res.status(201).json(producto)
})

/**
 * Actualiza los datos de un producto.
 */
export const actualizarProducto = asyncHandler(async (req: Request, res: Response) => {
  const parsed = actualizarProductoSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: mensajeDeValidacion(parsed.error), detalle: z.flattenError(parsed.error) })
    return
  }
  const { precioAnterior, fotoPrincipal, ...cambios } = parsed.data
  const producto = await catalogService.actualizarProducto(req.params.id as string, cambios, { precioAnterior, fotoPrincipal })
  res.json(producto)
})

/**
 * Agrega una foto (multipart, campo "imagenes") a un producto. Una por petición: así un fallo no deja
 * la duda de cuáles quedaron guardadas.
 */
export const agregarFoto = asyncHandler(async (req: Request, res: Response) => {
  const archivos = Array.isArray(req.files) ? req.files : []
  if (archivos.length !== 1) {
    res.status(400).json({ error: 'Envía una foto por vez.' })
    return
  }
  const producto = await catalogService.agregarFoto(req.params.id as string, archivos[0].buffer)
  res.status(201).json(producto)
})

const cambiarFotoSchema = z.object({ accion: z.enum(['quitar', 'principal']), url: z.string().min(1) }).strict()

/**
 * Quita una foto de un producto o la pone de principal.
 */
export const cambiarFoto = asyncHandler(async (req: Request, res: Response) => {
  const parsed = cambiarFotoSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: mensajeDeValidacion(parsed.error), detalle: z.flattenError(parsed.error) })
    return
  }
  const producto = await catalogService.cambiarFoto(req.params.id as string, parsed.data.accion, parsed.data.url)
  res.json(producto)
})

/**
 * Elimina físicamente un producto.
 */
export const eliminarProducto = asyncHandler(async (req: Request, res: Response) => {
  await catalogService.eliminarProducto(req.params.id as string)
  res.status(204).send()
})
