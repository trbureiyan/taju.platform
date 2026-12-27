import type { NextFunction, Request, Response } from 'express'
import { z } from 'zod'
import * as authService from './auth.service.js'
import { AppError } from '../../lib/errors.js'
import { MENSAJES_VALIDACION, mensajeDeValidacion, nombreObligatorio } from '../../lib/validacion.js'

// min(8) en registro, min(1) en login - login no valida fuerza de clave, solo que venga algo;
// el registro exige aceptaDatos: true (Ley 1581)
const registrarSchema = z.object({
  nombre: nombreObligatorio.regex(/\p{L}/u, MENSAJES_VALIDACION.nombreSinLetras),
  email: z.string().email(),
  // los espacios cuentan (NIST 800-63B), pero no una contraseña hecha solo de ellos
  // bcrypt ignora lo que pasa de 72 bytes: sin el tope, dos claves que solo difieren despues de ahi abrian la cuenta.
  // solo en el registro: el ingreso no mide, para no dejar fuera cuentas ya creadas
  password: z
    .string()
    .min(8)
    .refine((p) => p.trim().length > 0, MENSAJES_VALIDACION.contrasenaEnBlanco)
    .refine((p) => Buffer.byteLength(p, 'utf8') <= 72, MENSAJES_VALIDACION.contrasenaLarga),
  // literal true: ni ausente, ni "true", ni 1; la versión y la fecha las sella el servidor
  aceptaDatos: z.literal(true),
})

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

// zod valida forma; el service lanza AppError para reglas de negocio (correo repetido).
// cualquier otra excepcion (Mongo caido, bcrypt, JWT_SECRET ausente) se delega a errorHandler via next
/**
 * Maneja el registro de un nuevo usuario.
 * @returns { token, usuario } con status 201.
 */
export async function registrar(req: Request, res: Response, next: NextFunction): Promise<void> {
  const parsed = registrarSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: mensajeDeValidacion(parsed.error), detalle: z.flattenError(parsed.error) })
    return
  }
  try {
    const result = await authService.registrar(
      parsed.data.nombre,
      parsed.data.email,
      parsed.data.password,
      parsed.data.aceptaDatos,
    )
    res.status(201).json(result)
  } catch (err) {
    if (err instanceof AppError) {
      res.status(err.status).json({ error: err.message })
      return
    }
    next(err)
  }
}

/**
 * Maneja el inicio de sesión de un usuario existente.
 * @returns { token, usuario } con status 200.
 */
export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  const parsed = loginSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Datos inválidos' })
    return
  }
  try {
    const result = await authService.iniciarSesion(parsed.data.email, parsed.data.password)
    res.json(result)
  } catch (err) {
    if (err instanceof AppError) {
      res.status(err.status).json({ error: err.message })
      return
    }
    next(err)
  }
}
