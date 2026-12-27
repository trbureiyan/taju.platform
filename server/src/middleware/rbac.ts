import type { Request, Response, NextFunction } from 'express'
import type { Rol } from '../types/index.js'
import { Usuario } from '../models/Usuario.js'
import { asyncHandler } from '../lib/errors.js'

/**
 * Factory de middleware que valida si el usuario tiene uno de los roles permitidos.
 * Requiere que requireAuth se haya ejecutado antes en la cadena.
 * @param roles - Lista de roles autorizados.
 * @returns Middleware que retorna 403 si el rol no coincide.
 */
export function requireRol(...roles: Rol[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    // requiere requireAuth antes en la cadena - si no hay req.usuario, nunca hubo sesion valida
    if (!req.usuario || !roles.includes(req.usuario.rol)) {
      res.status(403).json({ error: 'Sin permiso para esta operación' })
      return
    }
    next()
  }
}

/**
 * Confirma contra la base que la cuenta del token sigue siendo de administrador. El token dura 8 h y no se puede
 * revocar: sin esto, borrar la cuenta o quitarle el rol no cortaba su acceso hasta que venciera.
 * Va despues de requireAuth y requireRol('administrador').
 */
export const confirmarAdminVigente = asyncHandler(async (req, res, next) => {
  const vigente = await Usuario.exists({ _id: { $eq: req.usuario?.sub }, rol: 'administrador' })
  if (!vigente) {
    res.status(403).json({ error: 'Sin permiso para esta operación' })
    return
  }
  next()
})

/** Guardia de las rutas del taller: rol en el token y cuenta todavia vigente. */
export const soloAdmin = [requireRol('administrador'), confirmarAdminVigente]
