import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AdminCalendarioPage } from './AdminCalendarioPage'
import { api } from '../../lib/api'
import { pedidoAdmin } from '../../test/pedidos'

vi.mock('../../lib/api', () => ({ api: { get: vi.fn() } }))

afterEach(() => vi.clearAllMocks())

describe('AdminCalendarioPage', () => {
  it('un pedido cancelado no ocupa lugar en el calendario', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([
      pedidoAdmin({ _id: 'aaa111', estado: 'cancelado', fechaEntrega: '2026-10-07T15:00:00.000Z' }),
    ])
    render(<AdminCalendarioPage />)

    expect(await screen.findByText('No hay pedidos activos.')).toBeInTheDocument()
  })

  it('la semana va de lunes a domingo', async () => {
    // miercoles 7 de octubre: su semana es del lunes 5 al domingo 11
    vi.mocked(api.get).mockResolvedValueOnce([
      pedidoAdmin({ _id: 'aaa111', estado: 'confirmado', fechaEntrega: '2026-10-07T15:00:00.000Z' }),
    ])
    render(<AdminCalendarioPage />)

    expect(await screen.findByRole('heading', { name: /semana del 5 .*oct.* – 11 .*oct/i })).toBeInTheDocument()
  })

  it('si la lista no carga, explica que hacer sin mostrar el error crudo', async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(<AdminCalendarioPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/no pudimos cargar los pedidos/i)
    expect(screen.queryByText(/failed to fetch/i)).not.toBeInTheDocument()
  })

  it('pide todos los activos en una sola lectura', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([])
    render(<AdminCalendarioPage />)

    expect(await screen.findByText('No hay pedidos activos.')).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledExactlyOnceWith('/pedidos?grupo=activos')
  })

  it('muestra el nombre del pedido aunque la cuenta del cliente ya no exista', async () => {
    const huerfano = { ...pedidoAdmin({ _id: 'aaa111', estado: 'confirmado' }), cliente: null }
    vi.mocked(api.get).mockResolvedValueOnce([huerfano])
    render(<AdminCalendarioPage />)

    expect(await screen.findByText('Laura')).toBeInTheDocument()
  })

  it('separa las entregas por día, en orden, con la hora de cada una', async () => {
    // llegan desordenados: viernes 9 a las 3 p. m., miércoles 7 a las 4 p. m. y miércoles 7 a las 8 a. m. (Bogotá)
    vi.mocked(api.get).mockResolvedValueOnce([
      pedidoAdmin({ _id: 'aaa111', estado: 'confirmado', fechaEntrega: '2026-10-09T20:00:00.000Z', contacto: { nombre: 'Carla', telefono: '3192452842' } }),
      pedidoAdmin({ _id: 'bbb222', estado: 'confirmado', fechaEntrega: '2026-10-07T21:00:00.000Z', contacto: { nombre: 'Bruno', telefono: '3192452842' } }),
      pedidoAdmin({ _id: 'ccc333', estado: 'confirmado', fechaEntrega: '2026-10-07T13:00:00.000Z', contacto: { nombre: 'Ana', telefono: '3192452842' } }),
    ])
    render(<AdminCalendarioPage />)

    const dias = await screen.findAllByRole('heading', { level: 3 })
    expect(dias.map((d) => d.textContent)).toEqual([
      expect.stringMatching(/miércoles.*7.*oct/i),
      expect.stringMatching(/viernes.*9.*oct/i),
    ])
    const tarjetas = screen.getAllByRole('listitem').map((t) => t.textContent)
    expect(tarjetas).toEqual([
      expect.stringMatching(/8:00.*a.*Ana/),
      expect.stringMatching(/4:00.*p.*Bruno/),
      expect.stringMatching(/3:00.*p.*Carla/),
    ])
  })

  it('el día y la semana son los de Colombia, no los del equipo', async () => {
    // domingo 11 a las 9 p. m. en Bogotá ya es lunes 12 en UTC
    vi.mocked(api.get).mockResolvedValueOnce([
      pedidoAdmin({ _id: 'aaa111', estado: 'confirmado', fechaEntrega: '2026-10-12T02:00:00.000Z' }),
    ])
    render(<AdminCalendarioPage />)

    expect(await screen.findByRole('heading', { level: 2, name: /semana del 5 .*oct.* – 11 .*oct/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(/domingo.*11.*oct/i)
  })
})
