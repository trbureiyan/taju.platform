import { describe, it, expect } from 'vitest'
import { ANOTACION_VACIA, diasParaElegir, faltantesDeAnotacion, anotacionDe } from './anotacion'
import { pedidoAdmin } from '../test/pedidos'

describe('anotacion', () => {
  // lunes 28 dic 2026: el 31 cierra, el 1 es festivo
  it('muestra los proximos cinco dias y bloquea los cerrados', () => {
    const dias = diasParaElegir('2026-12-28')
    expect(dias.map((d) => d.fecha)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'])
    expect(dias.map((d) => d.cerrado)).toEqual([false, false, false, true, true])
    expect(dias[0].arriba).toBe('Hoy')
    expect(dias[1].arriba).toBe('Mañana')
  })

  it('no acepta una fecha que ya paso', () => {
    const a = { ...ANOTACION_VACIA, quien: 'Ana', otro: '3001234567', descripcion: 'x', cuando: 'otra' as const, fecha: '2026-12-01' }
    expect(faltantesDeAnotacion(a, '2026-12-28').map((f) => f.campo)).toEqual(['fecha'])
  })

  it('al corregir toma el dia en hora de Colombia y lo marca como "otra" si no esta a la vista', () => {
    const p = pedidoAdmin({ fechaEntrega: '2027-01-20T04:59:00.000Z' })
    expect(anotacionDe(p, '2026-12-28')).toMatchObject({ cuando: 'otra', fecha: '2027-01-19' })
  })
})
