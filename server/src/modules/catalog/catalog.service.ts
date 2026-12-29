import mongoose from 'mongoose'
import { Categoria } from '../../models/Categoria.js'
import { Producto } from '../../models/Producto.js'
import type { Familia } from '../../types/index.js'
import { eliminarImagen, subirImagen } from '../../lib/cloudinary.js'
import { AppError } from '../../lib/errors.js'

// ─── Categorias ─────────────────────────────────────────────────────────────

/**
 * Obtiene todas las categorías.
 * @param familia - Si se provee, filtra por esa familia.
 * @param esAdmin - Si es true, incluye categorías inactivas.
 * @returns Array de categorías planas.
 */
export async function listarCategorias(familia?: Familia, esAdmin = false) {
  const filtro: Record<string, unknown> = {}
  if (familia) filtro.familia = { $eq: familia }
  if (!esAdmin) filtro.activo = true
  return Categoria.find(filtro).sort({ nombre: 1 }).lean()
}

/**
 * Obtiene una categoría por su ID.
 * @param id - ID de la categoría.
 * @param esAdmin - Si es falso y la categoría está inactiva, lanza error 404.
 * @throws AppError 404 si no existe o está inactiva y no es admin.
 */
export async function obtenerCategoria(id: string, esAdmin = false) {
  const filtro: Record<string, unknown> = { _id: { $eq: id } }
  if (!esAdmin) filtro.activo = true
  const categoria = await Categoria.findOne(filtro).lean()
  if (!categoria) throw new AppError(404, 'Categoría no encontrada')
  return categoria
}

/**
 * Crea una nueva categoría. La familia se fija aquí y no puede modificarse después.
 */
export async function crearCategoria(datos: {
  nombre: string
  descripcion?: string
  familia: Familia
  dimensionesBase?: { etiqueta: string; valor: number }[]
}) {
  return Categoria.create(datos)
}

/**
 * Actualiza los datos permitidos de una categoría.
 * La familia no se expone aquí porque cambiarla rompería el snapshot embebido en pedidos ya hechos.
 */
export async function actualizarCategoria(
  id: string,
  datos: Partial<{ nombre: string; descripcion: string; activo: boolean }>,
) {
  // set + save y no findByIdAndUpdate: corre los validadores del modelo. Solo sobre lo que cambia, para poder
  // ocultar documentos antiguos que hoy no pasarian la validacion completa (nombre vacio)
  const categoria = await Categoria.findOne({ _id: { $eq: id } })
  await categoria?.set(datos).save({ validateModifiedOnly: true })
  if (!categoria) throw new AppError(404, 'Categoría no encontrada')
  return categoria
}

// ─── Productos ───────────────────────────────────────────────────────────────

/**
 * Obtiene los IDs de las categorías visibles según la familia y el rol.
 */
async function categoriasVisibles(familia: Familia | undefined, esAdmin: boolean) {
  const filtro: Record<string, unknown> = {}
  if (familia) filtro.familia = { $eq: familia }
  if (!esAdmin) filtro.activo = true
  return Categoria.find(filtro).select('_id').lean()
}

/**
 * Obtiene todos los productos, con su categoría poblada.
 * Si no es admin, oculta productos inactivos o cuyas categorías estén inactivas.
 * @param familia - Filtrar por familia.
 * @param categoriaId - Filtrar por categoría específica.
 * @param esAdmin - Si es true, incluye productos y categorías inactivas.
 */
export async function listarProductos(familia?: Familia, categoriaId?: string, esAdmin = false) {
  const filtro: Record<string, unknown> = {}
  if (!esAdmin) filtro.activo = true

  if (categoriaId) {
    if (!esAdmin) {
      // una categoria desactivada no expone sus productos aunque se conozca el id exacto
      const cat = await Categoria.findOne({ _id: { $eq: categoriaId }, activo: true }).select('_id').lean()
      if (!cat) return []
    }
    filtro.categoria = { $eq: categoriaId }
  } else if (familia) {
    // producto no guarda familia directo, asi que primero resolvemos que categorias pertenecen a ella
    const cats = await categoriasVisibles(familia, esAdmin)
    filtro.categoria = { $in: cats.map((c) => c._id) }
  } else if (!esAdmin) {
    // sin filtro de familia/categoria: igual hay que excluir productos cuya categoria este desactivada
    const cats = await categoriasVisibles(undefined, false)
    filtro.categoria = { $in: cats.map((c) => c._id) }
  }

  const productos = await Producto.find(filtro)
    .populate('categoria', 'nombre familia dimensionesBase')
    .sort({ nombre: 1 })
  return productos.map(entregar)
}

// sin lean(): al hidratar, Mongoose pone los valores por defecto del modelo en los documentos antiguos que no
// tienen precio, imagenes o especificaciones, y la web puede darlos por presentes
function entregar(producto: InstanceType<typeof Producto>) {
  return producto.toObject({ flattenMaps: true })
}

/**
 * Obtiene un producto individual poblado con su categoría.
 * @throws AppError 404 si no existe, o si está inactivo/su categoría está inactiva (y no es admin).
 */
export async function obtenerProducto(id: string, esAdmin = false) {
  const filtro: Record<string, unknown> = { _id: { $eq: id } }
  if (!esAdmin) filtro.activo = true
  const documento = await Producto.findOne(filtro).populate('categoria', 'nombre familia dimensionesBase activo')
  if (!documento) throw new AppError(404, 'Producto no encontrado')
  const producto = entregar(documento)
  // categoria desactivada oculta el producto en publico aunque el producto siga activo:true
  const categoria = producto.categoria as { activo?: boolean } | null
  if (!esAdmin && categoria && categoria.activo === false) throw new AppError(404, 'Producto no encontrado')
  if (esAdmin) return producto
  // el publico no necesita ver el flag de actividad de la categoria referenciada
  const categoriaPublica = { ...categoria }
  delete categoriaPublica.activo
  return { ...producto, categoria: categoriaPublica }
}

const MENSAJE_PRECIO_CAMBIADO =
  'Alguien cambió el precio mientras editabas. Cancela y vuelve a abrir Editar para ver el actual.'

type PrecioParcial = {
  unitario?: number | null
  escalas?: { cantidadMinima?: number | null; precioUnitario?: number | null }[]
}

// hay documentos antiguos con el precio a medias: lo que falta se lee como vacio en los dos lados
const MENSAJE_FOTO_CAMBIADA =
  'La foto principal cambió mientras elegías el color. Revisa la lámina con la foto actual y vuelve a elegir.'

const comparable = (precio?: PrecioParcial | null) =>
  JSON.stringify([precio?.unitario ?? null, (precio?.escalas ?? []).map((e) => [e.cantidadMinima ?? null, e.precioUnitario ?? null])])

function validarPrecioPorFamilia(familia: Familia, precio: { unitario?: number | null; escalas?: { cantidadMinima: number; precioUnitario: number }[] }) {
  if (familia === 'superficies') {
    if (!precio.escalas || precio.escalas.length === 0) {
      throw new AppError(400, 'Los productos de superficies requieren precio por escalas')
    }
    const cantidadMin = Math.min(...precio.escalas.map(e => e.cantidadMinima))
    if (cantidadMin < 12) {
      throw new AppError(400, 'La cantidad mínima para superficies es de 12 unidades')
    }
  } else {
    // el minimo para pedir sale de las escalas: en otra familia quedarian frenando pedidos sin verse
    if (precio.escalas?.length) throw new AppError(400, 'Solo los productos de superficies llevan precio por escalas')
    if (precio.unitario == null) {
      throw new AppError(400, 'Este producto requiere un precio unitario')
    }
  }
}

/**
 * Crea un producto asegurando que la categoría exista y el modelo de precio sea coherente.
 */
export async function crearProducto(datos: {
  nombre: string
  descripcionTecnica?: string
  categoria: string
  imagenes?: string[]
  especificacionesTecnicas?: Record<string, string>
  precio?: { unitario?: number | null; escalas?: { cantidadMinima: number; precioUnitario: number }[] }
}) {
  const cat = await Categoria.findOne({ _id: { $eq: datos.categoria } })
  if (!cat) throw new AppError(400, 'Categoría no encontrada')
  if (datos.precio) validarPrecioPorFamilia(cat.familia as Familia, datos.precio)
  return Producto.create(datos)
}

/**
 * Actualiza los datos de un producto.
 */
export async function actualizarProducto(
  id: string,
  datos: Partial<{
    nombre: string
    descripcionTecnica: string
    especificacionesTecnicas: Record<string, string>
    precio: { unitario?: number | null; escalas?: { cantidadMinima: number; precioUnitario: number }[] }
    colorLamina: string | null
    activo: boolean
  }>,
  // lo que la persona tenia delante al editar: si ya no es lo guardado, no se escribe nada
  visto: { precioAnterior?: PrecioParcial; fotoPrincipal?: string | null } = {},
) {
  const { precioAnterior, fotoPrincipal = null } = visto
  if (datos.precio) {
    const productoActual = await Producto.findOne({ _id: { $eq: id } }).populate('categoria', 'familia').lean()
    if (!productoActual || !productoActual.categoria) throw new AppError(404, 'Producto no encontrado')
    validarPrecioPorFamilia((productoActual.categoria as unknown as { familia: string }).familia as Familia, datos.precio)
  }
  // set + save y no findByIdAndUpdate: corre los validadores del modelo sobre lo que cambia
  const producto = await Producto.findOne({ _id: { $eq: id } })
  if (!producto) throw new AppError(404, 'Producto no encontrado')
  // condiciones que viajan en el filtro de la escritura: comprobar antes y escribir despues dejaba un hueco
  const exigido: Record<string, unknown> = {}
  if (datos.precio && precioAnterior) {
    // tal como esta guardado: el guardado exige que siga igual, o dos ediciones a la vez se pisaban
    const guardado = await Producto.findOne({ _id: { $eq: id } }, 'precio').lean()
    if (comparable(guardado?.precio) !== comparable(precioAnterior)) throw new AppError(409, MENSAJE_PRECIO_CAMBIADO)
    exigido.precio = guardado?.precio ?? null
  }
  // el color elegido es de una foto concreta. La comprobacion previa hace falta aparte del filtro: si el
  // color no cambia respecto al guardado, save no escribe nada y el filtro no llega a mirarse
  const fotoCambiada = (actual?: string) => datos.colorLamina !== undefined && (actual ?? null) !== fotoPrincipal
  if (fotoCambiada(producto.imagenes[0])) throw new AppError(409, MENSAJE_FOTO_CAMBIADA)
  if (datos.colorLamina !== undefined) {
    exigido['imagenes.0'] = fotoPrincipal === null ? { $exists: false } : { $eq: fotoPrincipal }
  }
  if (Object.keys(exigido).length > 0) producto.$where = exigido
  try {
    await producto.set(datos).save({ validateModifiedOnly: true })
  } catch (err) {
    if (!(err instanceof mongoose.Error.DocumentNotFoundError)) throw err
    const actual = await Producto.findOne({ _id: { $eq: id } }, 'imagenes').lean()
    throw new AppError(409, fotoCambiada(actual?.imagenes?.[0]) ? MENSAJE_FOTO_CAMBIADA : MENSAJE_PRECIO_CAMBIADO)
  }
  return producto
}

// la galeria del detalle muestra miniaturas en una fila: seis caben en un celular
export const MAX_FOTOS_PRODUCTO = 6
export const MENSAJE_MAX_FOTOS = `Cada producto admite hasta ${MAX_FOTOS_PRODUCTO} fotos. Quita una para agregar otra.`

// el color elegido es de la foto principal: si la principal cambia, se vuelve al automatico
const colorDeLamina = (cambiaLaPrincipal: object) => ({ $cond: [cambiaLaPrincipal, null, { $ifNull: ['$colorLamina', null] }] })

/**
 * Sube una foto de catálogo y la agrega al final de las fotos del producto.
 * @throws AppError 404 si el producto no existe, 409 si ya tiene MAX_FOTOS_PRODUCTO.
 */
export async function agregarFoto(id: string, buffer: Buffer) {
  const actual = await Producto.findOne({ _id: { $eq: id } }, 'imagenes').lean()
  if (!actual) throw new AppError(404, 'Producto no encontrado')
  if ((actual.imagenes?.length ?? 0) >= MAX_FOTOS_PRODUCTO) throw new AppError(409, MENSAJE_MAX_FOTOS)

  const { url, publicId } = await subirImagen(buffer, 'taju/catalogo')
  // $push con la condicion en el filtro: dos subidas a la vez no se pisan ni pasan del tope
  let producto = null
  try {
    producto = await Producto.findOneAndUpdate(
      { _id: { $eq: id }, [`imagenes.${MAX_FOTOS_PRODUCTO - 1}`]: { $exists: false } },
      // la primera foto pasa a ser la principal: el color de la lamina vuelve al automatico
      [
        {
          $set: {
            imagenes: { $concatArrays: [{ $ifNull: ['$imagenes', []] }, [{ $literal: url }]] },
            colorLamina: colorDeLamina({ $eq: [{ $size: { $ifNull: ['$imagenes', []] } }, 0] }),
          },
        },
      ],
      { returnDocument: 'after', updatePipeline: true },
    )
  } finally {
    // nada apunta a esta foto si no quedo guardada
    if (!producto) await eliminarImagen(publicId).catch(() => undefined)
  }
  if (!producto) {
    if (await Producto.exists({ _id: { $eq: id } })) throw new AppError(409, MENSAJE_MAX_FOTOS)
    throw new AppError(404, 'Producto no encontrado')
  }
  return producto
}

/**
 * Quita una foto o la pasa de primera. Cada cambio toca solo esa foto, en una sola operación: quien tenga la
 * galería desactualizada no borra las que subió otra persona ni revive las que quitó.
 * No borra nada de Cloudinary.
 * @throws AppError 404 si el producto no existe, 409 si esa foto ya no está en él.
 */
export async function cambiarFoto(id: string, accion: 'quitar' | 'principal', url: string) {
  const filtro = { _id: { $eq: id }, imagenes: { $eq: url } }
  // $literal: en un pipeline, un texto que empiece por $ se leeria como el nombre de un campo
  const esPrincipal = { $eq: [{ $arrayElemAt: ['$imagenes', 0] }, { $literal: url }] }
  const otras = { $filter: { input: '$imagenes', cond: { $ne: ['$$this', { $literal: url }] } } }
  const producto = await Producto.findOneAndUpdate(
    filtro,
    [
      {
        $set:
          accion === 'quitar'
            ? { imagenes: otras, colorLamina: colorDeLamina(esPrincipal) }
            : { imagenes: { $concatArrays: [[{ $literal: url }], otras] }, colorLamina: colorDeLamina({ $not: [esPrincipal] }) },
      },
    ],
    { returnDocument: 'after', updatePipeline: true },
  )
  if (producto) return producto
  if (await Producto.exists({ _id: { $eq: id } })) {
    throw new AppError(409, 'Las fotos cambiaron desde que abriste este producto. Ya ves las actuales: revisa y vuelve a intentarlo.')
  }
  throw new AppError(404, 'Producto no encontrado')
}

/**
 * Elimina un producto.
 */
export async function eliminarProducto(id: string) {
  const producto = await Producto.findOneAndDelete({ _id: { $eq: id } })
  if (!producto) throw new AppError(404, 'Producto no encontrado')
}
