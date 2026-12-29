import { describe, it, expect } from 'vitest'
import { accionDe, esAtrasado, esParaHoy, etapaDe, fechaDeTarjeta, porUrgencia } from './tablero'
import { pedidoAdmin } from '../test/pedidos'

// lunes 28 dic 2026, 10 a. m. en Bogotá
const ahora = new Date('2026-12-28T15:00:00.000Z')
const contactadoEn = '2026-12-27T15:00:00.000Z'

describe('tablero', () => {
  it('agrupa los estados en cuatro etapas y deja fuera los cerrados', () => {
    expect((['recibido', 'en_revision', 'confirmado', 'en_produccion', 'listo_para_entrega', 'entregado', 'cancelado'] as const).map(etapaDe))
      .toEqual(['responder', 'responder', 'empezar', 'produccion', 'entregar', null, null])
  })

  it('atrasado es una entrega acordada que ya pasó en un pedido abierto', () => {
    const ayer = '2026-12-27T21:00:00.000Z'
    expect(esAtrasado(pedidoAdmin({ estado: 'confirmado', fechaEntrega: ayer }), ahora)).toBe(true)
    expect(esAtrasado(pedidoAdmin({ estado: 'entregado', fechaEntrega: ayer }), ahora)).toBe(false)
    expect(esAtrasado(pedidoAdmin({ estado: 'confirmado', fechaEntrega: null }), ahora)).toBe(false)
  })

  it('nombra la fecha como la diría el taller', () => {
    const de = (fechaEntrega: string | null, fechaDeseada: string | null = null) =>
      fechaDeTarjeta(pedidoAdmin({ estado: 'confirmado', fechaEntrega, fechaDeseada }), ahora)
    expect(de('2026-12-27T21:00:00.000Z')).toEqual({ texto: 'Atrasado: ayer', tono: 'atrasado' })
    expect(de('2026-12-20T21:00:00.000Z')).toEqual({ texto: 'Atrasado: 20 de dic', tono: 'atrasado' })
    expect(de('2026-12-28T21:00:00.000Z')).toEqual({ texto: 'Hoy 4 p. m.', tono: 'hoy' })
    expect(de('2026-12-28T21:30:00.000Z')).toEqual({ texto: 'Hoy 4:30 p. m.', tono: 'hoy' })
    expect(de('2026-12-29T21:00:00.000Z')).toEqual({ texto: 'Mañana', tono: 'normal' })
    expect(de('2027-01-02T15:00:00.000Z')).toEqual({ texto: 'sáb, 2 de ene', tono: 'normal' })
    expect(de(null, '2027-01-02T15:00:00.000Z')).toEqual({ texto: 'Pide: sáb, 2 de ene', tono: 'normal' })
    expect(de(null)).toEqual({ texto: 'Sin fecha', tono: 'normal' })
  })

  it('para hoy no incluye lo que ya se atrasó esta mañana', () => {
    expect(esParaHoy(pedidoAdmin({ estado: 'confirmado', fechaEntrega: '2026-12-28T21:00:00.000Z' }), ahora)).toBe(true)
    expect(esParaHoy(pedidoAdmin({ estado: 'confirmado', fechaEntrega: '2026-12-28T13:00:00.000Z' }), ahora)).toBe(false)
  })

  it('ordena por la entrega acordada y deja al final lo que no tiene fecha', () => {
    const p = (_id: string, fechaEntrega: string | null) => pedidoAdmin({ _id, fechaEntrega, fechaDeseada: null })
    const orden = [p('sin', null), p('tarde', '2027-01-05T15:00:00.000Z'), p('antes', '2026-12-29T15:00:00.000Z')].sort(porUrgencia)
    expect(orden.map((x) => x._id)).toEqual(['antes', 'tarde', 'sin'])
  })

  it('cada pedido ofrece una sola acción, y si falta algo lleva a registrarlo', () => {
    expect(accionDe(pedidoAdmin({ estado: 'recibido' }))).toEqual({ tipo: 'contactar', texto: 'Ya le escribí' })
    expect(accionDe(pedidoAdmin({ estado: 'en_revision', contactadoEn, fechaEntrega: null }))).toEqual({ tipo: 'completar', texto: 'Poner fecha' })
    expect(accionDe(pedidoAdmin({ estado: 'confirmado', contactadoEn }))).toEqual({ tipo: 'completar', texto: 'Registrar anticipo' })
    expect(accionDe({ ...pedidoAdmin({ estado: 'confirmado', contactadoEn }), cuentaAbierta: true })).toEqual({ tipo: 'avanzar', texto: 'Empezar' })
    expect(accionDe(pedidoAdmin({ estado: 'entregado' }))).toBeNull()
  })
})

describe('orden por urgencia', () => {
  const p = (_id: string, fechaEntrega: string | null, fechaDeseada: string | null = null, fechaSolicitud?: string) =>
    pedidoAdmin({ _id, fechaEntrega, fechaDeseada, fechaSolicitud })
  const orden = (...lista: ReturnType<typeof p>[]) => [...lista].sort(porUrgencia).map((x) => x._id)

  it('un compromiso vencido va antes que una solicitud más antigua sin acuerdo', () => {
    expect(orden(p('solicitud', null, '2026-12-24T15:00:00.000Z'), p('acuerdo', '2026-12-28T13:00:00.000Z'))).toEqual(['acuerdo', 'solicitud'])
  })

  it('acordados, luego pedidos y al final sin fecha, cada grupo por fecha', () => {
    expect(
      orden(
        p('sin', null),
        p('pide-tarde', null, '2027-01-09T15:00:00.000Z'),
        p('proximo', '2027-01-05T15:00:00.000Z'),
        p('pide-antes', null, '2026-12-30T15:00:00.000Z'),
        p('vencido', '2026-12-20T15:00:00.000Z'),
      ),
    ).toEqual(['vencido', 'proximo', 'pide-antes', 'pide-tarde', 'sin'])
  })

  it('a igual fecha manda quien pidió primero, sin depender del orden de llegada', () => {
    const f = '2027-01-05T15:00:00.000Z'
    const a = p('a', f, null, '2026-12-02T15:00:00.000Z')
    const b = p('b', f, null, '2026-12-01T15:00:00.000Z')
    expect(orden(a, b)).toEqual(['b', 'a'])
    expect(orden(b, a)).toEqual(['b', 'a'])
  })
})
