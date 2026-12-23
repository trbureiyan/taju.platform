import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import * as authController from './auth.controller.js'

interface OpcionesLimite {
  skip?: () => boolean
}

/**
 * Router de acceso. La opcion existe para que los tests lo armen con el limite encendido.
 * @param opciones - `skip` para saltar el limite.
 * @returns Router con un limite para el ingreso y otro para el registro.
 */
export function crearAuthRouter({ skip = () => process.env.NODE_ENV === 'test' }: OpcionesLimite = {}) {
  const comun = {
    windowMs: 15 * 60 * 1000,
    standardHeaders: false,
    legacyHeaders: false,
    // en tests de integracion se salta para no contaminar requests; auth.routes.test.ts lo enciende
    skip,
    message: { error: 'Demasiados intentos. Esperá unos minutos antes de volver a intentarlo.' },
  }
  // solo cuentan los fallos: frena la fuerza bruta sin dejar fuera a quienes comparten conexion e ingresan bien
  const limiteIngreso = rateLimit({ ...comun, limit: 10, skipSuccessfulRequests: true })
  // tope de trabajo por conexion: cada ingreso cuesta un bcrypt, acierte o no
  const limiteIngresoTotal = rateLimit({ ...comun, limit: 100 })
  // aqui cuentan tambien los aciertos, porque cada uno crea una cuenta
  const limiteRegistro = rateLimit({ ...comun, limit: 30 })

  const router = Router()

  // registrar y login son publicas por definicion; no hay /me: el token vive en memoria y el cliente no confirma la sesion al recargar
  router.post('/registrar', limiteRegistro, authController.registrar)
  router.post('/login', limiteIngresoTotal, limiteIngreso, authController.login)

  return router
}

const routerAuth = crearAuthRouter()

export default routerAuth
