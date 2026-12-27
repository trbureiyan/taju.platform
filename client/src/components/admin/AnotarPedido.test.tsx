import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AnotarPedido } from './AnotarPedido'
import { api, ErrorApi } from '../../lib/api'
import { pedidoAdmin } from '../../test/pedidos'
import type { PedidoAdmin } from '../../types'

vi.mock('../../lib/api', async (original) => {
  const real = await original<typeof import('../../lib/api')>()
  return { ...real, api: { get: vi.fn(), patch: vi.fn(), post: vi.fn() } }
})

const CONTEXTO = {
  clientes: [{ nombre: 'Marta Rojas', telefono: '3105550142', total: 2, abiertos: [{ estado: 'listo_para_entrega', descripcion: 'Cartel' }] }],
  responsables: ['Andrea'],
}

const anotado = (cambios: Partial<PedidoAdmin> = {}): PedidoAdmin => ({
  ...pedidoAdmin({ _id: 'abc123', estado: 'en_revision', contacto: { nombre: 'Marta Rojas', telefono: '3105550142' } }),
  cliente: null,
  producto: undefined,
  categoria: undefined,
  dimensiones: undefined,
  origen: 'whatsapp',
  descripcion: '12 toppers',
  fechaEntrega: null,
  ...cambios,
})

beforeEach(() => {
  vi.mocked(api.get).mockResolvedValue(CONTEXTO)
})
afterEach(() => vi.clearAllMocks())

async function abrir(onGuardado = vi.fn()) {
  const usuario = userEvent.setup()
  render(<AnotarPedido onGuardado={onGuardado} />)
  await usuario.click(screen.getByRole('button', { name: 'Anotar pedido' }))
  return { usuario, onGuardado, dialogo: screen.getByRole('dialog') }
}

const enviar = () => screen.getAllByRole('button', { name: 'Anotar pedido' }).slice(-1)[0]

describe('AnotarPedido', () => {
  it('reconoce a un cliente por el nombre, muestra sus pedidos abiertos y guarda con Enter', async () => {
    vi.mocked(api.post).mockResolvedValueOnce(anotado())
    const { usuario, onGuardado } = await abrir()
    expect(screen.getByLabelText('¿Quién pide?')).toHaveFocus()

    await usuario.type(screen.getByLabelText('¿Quién pide?'), 'mar')
    await usuario.click(await screen.findByRole('button', { name: /Marta Rojas/ }))
    expect(screen.getByText('Listo para entrega: Cartel')).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Sin fecha aún' }))
    await usuario.click(screen.getByRole('button', { name: 'Andrea' }))
    await usuario.type(screen.getByLabelText('¿Qué quiere?'), '12 toppers{Enter}')

    expect(api.post).toHaveBeenCalledWith('/pedidos/taller', {
      clave: expect.any(String),
      origen: 'whatsapp',
      nombre: 'Marta Rojas',
      telefono: '3105550142',
      descripcion: '12 toppers',
      fecha: null,
      responsable: 'Andrea',
      entrega: { metodo: 'recoger', detalle: '' },
    })
    expect(onGuardado).toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Confirmar por WhatsApp' })).toHaveAttribute(
      'href',
      expect.stringContaining('https://wa.me/573105550142'),
    )
  })

  it('acepta empezar por el celular y pide el nombre', async () => {
    vi.mocked(api.post).mockResolvedValueOnce(anotado())
    const { usuario } = await abrir()

    await usuario.type(screen.getByLabelText('¿Quién pide?'), '300 123 4567')
    await usuario.type(screen.getByLabelText('Nombre'), 'Luis')
    await usuario.type(screen.getByLabelText('¿Qué quiere?'), 'Letrero')
    await usuario.click(screen.getByRole('button', { name: 'Sin fecha aún' }))
    await usuario.click(enviar())

    expect(api.post).toHaveBeenCalledWith('/pedidos/taller', expect.objectContaining({ nombre: 'Luis', telefono: '3001234567' }))
  })

  it('dice que falta, no envia y lleva el foco al primer dato pendiente', async () => {
    const { usuario } = await abrir()
    await usuario.type(screen.getByLabelText('¿Quién pide?'), 'Luis')
    await usuario.click(enviar())

    expect(api.post).not.toHaveBeenCalled()
    expect(screen.getByText(/Falta el celular.*qué quiere.*para cuándo/)).toBeInTheDocument()
    expect(screen.getByLabelText('Celular')).toHaveFocus()
  })

  it('si el envio falla conserva lo escrito, tambien al cerrar, y reintenta con la misma clave', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new TypeError('red')).mockRejectedValueOnce(new ErrorApi('Motivo del server', 409))
    const { usuario } = await abrir()
    await usuario.type(screen.getByLabelText('¿Quién pide?'), 'Luis')
    await usuario.type(screen.getByLabelText('Celular'), '3001234567')
    await usuario.type(screen.getByLabelText('¿Qué quiere?'), 'Letrero')
    await usuario.click(screen.getByRole('button', { name: 'Sin fecha aún' }))
    await usuario.click(enviar())
    expect(screen.getByRole('alert')).toHaveTextContent('Lo que escribiste sigue aquí')

    await usuario.click(screen.getByRole('button', { name: 'Cerrar' }))
    await usuario.click(screen.getByRole('button', { name: 'Anotar pedido' }))
    expect(screen.getByLabelText('¿Qué quiere?')).toHaveValue('Letrero')
    await usuario.click(enviar())
    expect(screen.getByRole('alert')).toHaveTextContent('Motivo del server')

    const [primero, segundo] = vi.mocked(api.post).mock.calls.map((c) => (c[1] as { clave: string }).clave)
    expect(segundo).toBe(primero)
  })

  it('corrige un pedido anotado sin crear otro', async () => {
    vi.mocked(api.patch).mockResolvedValueOnce(anotado({ descripcion: '24 toppers' }))
    const usuario = userEvent.setup()
    const terminar = vi.fn()
    render(<AnotarPedido onGuardado={vi.fn()} corregir={anotado()} onTerminarCorreccion={terminar} />)

    const que = screen.getByLabelText('¿Qué quiere?')
    await usuario.clear(que)
    await usuario.type(que, '24 toppers')
    await usuario.click(screen.getByRole('button', { name: 'Guardar corrección' }))

    expect(api.patch).toHaveBeenCalledWith('/pedidos/abc123/taller', expect.objectContaining({ descripcion: '24 toppers', fecha: null }))
    expect(api.post).not.toHaveBeenCalled()
    expect(terminar).toHaveBeenCalled()
  })

  it('avisa a la pagina cuando el servidor rechaza el envio por falta de permiso', async () => {
    const rechazo = new ErrorApi('sin permiso', 403)
    vi.mocked(api.post).mockRejectedValueOnce(rechazo)
    const onFallo = vi.fn()
    const usuario = userEvent.setup()
    render(<AnotarPedido onGuardado={vi.fn()} onFallo={onFallo} />)
    await usuario.click(screen.getByRole('button', { name: 'Anotar pedido' }))
    await usuario.type(screen.getByLabelText('¿Quién pide?'), 'Marta Rojas')
    await usuario.type(screen.getByLabelText('Celular'), '3105550142')
    await usuario.click(screen.getByRole('button', { name: 'Sin fecha aún' }))
    await usuario.type(screen.getByLabelText('¿Qué quiere?'), '12 toppers{Enter}')

    expect(onFallo).toHaveBeenCalledWith(rechazo)
  })

  it('al corregir no deja perder en silencio el anticipo ya registrado', async () => {
    const pedido = anotado({ pago: { monto: 20000, medio: 'nequi', registradoEn: '2026-12-20T15:00:00.000Z' } })
    const usuario = userEvent.setup()
    render(<AnotarPedido onGuardado={vi.fn()} corregir={pedido} />)

    expect(screen.getByRole('button', { name: '+ Abono' })).toBeDisabled()
    await usuario.clear(screen.getByLabelText('Valor del abono'))
    await usuario.click(screen.getByRole('button', { name: 'Guardar corrección' }))
    expect(api.patch).not.toHaveBeenCalled()
  })
})
