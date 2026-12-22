import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { conectarMongoDePrueba, desconectarMongoDePrueba } from './test/mongo.js'

// Una API deprecada que hoy solo avisa es la que rompe el siguiente major.
const avisos = vi.spyOn(process, 'emitWarning')
const deprecaciones = () => avisos.mock.calls.map((c) => c.map(String).join(' ')).filter((a) => /deprecat/i.test(a))

describe('sin APIs deprecadas en ejecución', () => {
  beforeAll(conectarMongoDePrueba)
  afterAll(desconectarMongoDePrueba)

  it('arranca la app y actualiza catalogo sin avisos', async () => {
    const { crearApp } = await import('./app.js')
    const catalogo = await import('./modules/catalog/catalog.service.js')
    crearApp()
    const categoria = await catalogo.crearCategoria({ nombre: 'Toppers', familia: 'toppers' })
    const actualizada = await catalogo.actualizarCategoria(String(categoria._id), { nombre: 'Cake toppers' })

    expect(actualizada.nombre).toBe('Cake toppers')
    expect(deprecaciones()).toEqual([])
  })
})
