import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { conectarMongoDePrueba, desconectarMongoDePrueba } from './test/mongo.js'

// Una API deprecada que hoy solo avisa es la que rompe el siguiente major.
const avisos = vi.spyOn(process, 'emitWarning')
// el tipo puede llegar como texto o dentro de las opciones ({ type: 'DeprecationWarning' })
const texto = (argumento: unknown) =>
  typeof argumento === 'object' && argumento && 'type' in argumento ? String(argumento.type) : String(argumento)
const deprecaciones = () => avisos.mock.calls.map((c) => c.map(texto).join(' ')).filter((a) => /deprecat/i.test(a))

describe('sin APIs deprecadas en ejecución', () => {
  it('reconoce un aviso cuyo tipo llega en las opciones', () => {
    avisos.mockImplementationOnce(() => undefined)
    process.emitWarning('API antigua', { type: 'DeprecationWarning' })
    expect(deprecaciones()).toHaveLength(1)
    avisos.mockClear()
  })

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
