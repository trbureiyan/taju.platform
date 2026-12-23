import { describe, it, expect, vi } from 'vitest'
import express from 'express'
import request from 'supertest'
import { crearAuthRouter } from './auth.routes.js'

// sin MongoDB: el controller se sustituye por uno que acierta o falla segun el cuerpo
vi.mock('./auth.controller.js', () => ({
  login: (req: express.Request, res: express.Response) => res.status(req.body.falla ? 401 : 200).json({}),
  registrar: (_req: express.Request, res: express.Response) => res.status(201).json({}),
}))

// el router real con el limite encendido; cada app tiene sus propios contadores
function crearApp() {
  const app = express()
  app.use(express.json())
  app.use(crearAuthRouter({ skip: () => false }))
  return app
}

async function repetir(veces: number, peticion: () => request.Test) {
  const estados: number[] = []
  for (let i = 0; i < veces; i++) estados.push((await peticion()).status)
  return estados
}

describe('rate limiting — auth routes', () => {
  it('los ingresos correctos no gastan el limite', async () => {
    const app = crearApp()
    const estados = await repetir(20, () => request(app).post('/login').send({}))
    expect(estados.every((e) => e === 200)).toBe(true)
  })

  it('tras 10 ingresos fallidos bloquea con 429', async () => {
    const app = crearApp()
    const estados = await repetir(10, () => request(app).post('/login').send({ falla: true }))
    expect(estados.every((e) => e === 401)).toBe(true)

    const res = await request(app).post('/login').send({ falla: true })
    expect(res.status).toBe(429)
    expect(res.body.error).toMatch(/Demasiados intentos/)
  })

  it('tambien hay un tope total de ingresos por conexion, aciertos incluidos', async () => {
    const app = crearApp()
    const estados = await repetir(100, () => request(app).post('/login').send({}))
    expect(estados.every((e) => e === 200)).toBe(true)

    expect((await request(app).post('/login').send({})).status).toBe(429)
  })

  it('el registro admite 30 cuentas por ventana y bloquea la siguiente', async () => {
    const app = crearApp()
    const estados = await repetir(30, () => request(app).post('/registrar').send({}))
    expect(estados.every((e) => e === 201)).toBe(true)

    expect((await request(app).post('/registrar').send({})).status).toBe(429)
  })

  it('agotar el ingreso no bloquea el registro', async () => {
    const app = crearApp()
    await repetir(11, () => request(app).post('/login').send({ falla: true }))
    expect((await request(app).post('/registrar').send({})).status).toBe(201)
  })

  it('no expone RateLimit-Limit en la respuesta (standardHeaders: false)', async () => {
    const res = await request(crearApp()).post('/login').send({})
    expect(res.headers['ratelimit-limit']).toBeUndefined()
  })
})
