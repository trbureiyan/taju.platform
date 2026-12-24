import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import * as catalogController from './catalog.controller.js'
import { attachUsuarioOpcional, requireAuth } from '../../middleware/auth.js'
import { requireRol } from '../../middleware/rbac.js'

// 300 por IP en 15 min (#122): una visita gasta dos o tres peticiones, asi que sobra para un taller detras de una
// sola conexion y frena un script que quiera saturar el servidor. Definido en este archivo, igual que en pedidos,
// para que el analisis estatico lo vea
interface OpcionesLimite {
  max?: number
  skip?: () => boolean
}

/**
 * Router de productos. Las opciones existen para que los tests lo armen con el limite encendido y bajo.
 * @param opciones - `max` de peticiones por ventana y `skip` para saltar el limite.
 * @returns Router con el limite en todas sus rutas, antes de la autenticacion.
 */
export function crearCatalogoRouter({ max = 300, skip = () => process.env.NODE_ENV === 'test' }: OpcionesLimite = {}) {
  const limiteCatalogo = rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: false,
    legacyHeaders: false,
    skip,
    message: { error: 'Recibimos muchas solicitudes seguidas desde tu conexión. Espera unos minutos y vuelve a intentarlo.' },
  })

  const router = Router()

  // lectura publica - cualquiera navega el catalogo sin cuenta; con sesion admin ve inactivos tambien
  router.get('/', limiteCatalogo, attachUsuarioOpcional, catalogController.listarProductos)
  router.get('/:id', limiteCatalogo, attachUsuarioOpcional, catalogController.obtenerProducto)
  router.post('/', limiteCatalogo, requireAuth, requireRol('administrador'), catalogController.crearProducto)
  router.patch('/:id', limiteCatalogo, requireAuth, requireRol('administrador'), catalogController.actualizarProducto)
  router.delete('/:id', limiteCatalogo, requireAuth, requireRol('administrador'), catalogController.eliminarProducto)

  return router
}

const routerCatalogo = crearCatalogoRouter()

export default routerCatalogo
