import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AdminPedidosPage } from './AdminPedidosPage'
import { SnackbarProvider } from '../../components/ui/Snackbar'
import { api, ErrorApi } from '../../lib/api'
import { pedidoAdmin, antiguo } from '../../test/pedidos'
import { codigoPedido } from '../../lib/pedido'

// ErrorApi real: la pagina solo muestra el texto del server en un 409, el resto cae a un aviso neutro
vi.mock('../../lib/api', async (original) => {
  const real = await original<typeof import('../../lib/api')>()
  return { ...real, api: { get: vi.fn(), patch: vi.fn(), post: vi.fn() } }
})

// cada prueba encola la respuesta de los activos; la de los cerrados cae aqui, vacia
beforeEach(() => {
  vi.mocked(api.get).mockResolvedValue([])
})
afterEach(() => vi.clearAllMocks())

function renderizar() {
  return render(
    <SnackbarProvider>
      <AdminPedidosPage />
    </SnackbarProvider>,
  )
}

describe('AdminPedidosPage', () => {
  it('una fila con forma antigua (sin contacto ni entrega) se pinta sin dejar el panel en blanco', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([antiguo(pedidoAdmin({ _id: 'abc123' }))])
    renderizar()

    expect(await screen.findByRole('article', { name: /TJ-ABC123/ })).toBeInTheDocument()
  })

  it('la respuesta de "Ya le escribí" con forma antigua tampoco rompe la fila', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123', estado: 'recibido' })])
    vi.mocked(api.post).mockResolvedValueOnce(antiguo(pedidoAdmin({ _id: 'abc123', estado: 'en_revision' })))
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: 'Ya le escribí' }))

    expect(await screen.findByText(/tj-abc123 marcado como contactado/i)).toBeInTheDocument()
    expect(screen.getByRole('article', { name: /TJ-ABC123/ })).toBeInTheDocument()
  })

  it('reparte los pedidos abiertos en las cuatro etapas', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([
      pedidoAdmin({ _id: 'aaa111', estado: 'recibido' }),
      pedidoAdmin({ _id: 'bbb222', estado: 'en_produccion' }),
    ])
    renderizar()

    const responder = await screen.findByRole('region', { name: /^Por responder/ })
    expect(within(responder).getByRole('article', { name: /TJ-AAA111/ })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: /^En producción/ })).getByRole('article', { name: /TJ-BBB222/ })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: /^Por empezar/ })).getByText('Nada aquí.')).toBeInTheDocument()
  })

  it('el filtro "Atrasados" deja solo lo que pasó su entrega, y la tarjeta lo dice', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([
      pedidoAdmin({ _id: 'aaa111', estado: 'en_produccion', fechaEntrega: '2020-01-01T15:00:00.000Z' }),
      pedidoAdmin({ _id: 'bbb222', estado: 'en_produccion', fechaEntrega: '2099-01-01T15:00:00.000Z' }),
    ])
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: 'Atrasados (1)' }))

    expect(screen.getByRole('article', { name: /TJ-AAA111/ })).toHaveTextContent(/atrasado:/i)
    expect(screen.queryByRole('article', { name: /TJ-BBB222/ })).not.toBeInTheDocument()
  })

  it('el celular del cliente es un enlace a su WhatsApp con la solicitud nombrada por su codigo', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123' })])
    renderizar()

    const enlace = await screen.findByRole('link', { name: 'Escribir por WhatsApp a Laura' })
    expect(enlace).toHaveAttribute('href', expect.stringContaining('wa.me/573192452842'))
    expect(decodeURIComponent(enlace.getAttribute('href')!)).toContain(codigoPedido({ _id: 'abc123' }))
  })

  it('"Ya le escribí" marca el contacto, mueve la fila a en revision y avisa', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123', estado: 'recibido' })])
    vi.mocked(api.post).mockResolvedValueOnce(
      pedidoAdmin({ _id: 'abc123', estado: 'en_revision', contactadoEn: '2026-09-28T15:00:00.000Z' }),
    )
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: 'Ya le escribí' }))

    expect(api.post).toHaveBeenCalledWith('/pedidos/abc123/contacto', {})
    expect(await screen.findByText(/tj-abc123 marcado como contactado/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ya le escribí' })).not.toBeInTheDocument()
  })

  // [Review Focus] lo que falta se ofrece como la accion de la tarjeta, no se descubre al fallar
  it('sin acuerdo completo la accion es registrar lo que falta, y abre el acuerdo', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([
      pedidoAdmin({ _id: 'abc123', estado: 'en_revision', contactadoEn: '2026-09-28T15:00:00.000Z' }),
    ])
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: 'Poner fecha' }))

    expect(screen.getByRole('dialog', { name: 'Acuerdo de TJ-ABC123' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirmar pedido' })).not.toBeInTheDocument()
  })

  it('con el acuerdo completo, avanzar pide confirmacion en un dialogo y luego lo ejecuta', async () => {
    const listo = pedidoAdmin({
      _id: 'abc123',
      estado: 'en_revision',
      contactadoEn: '2026-09-28T15:00:00.000Z',
      fechaEntrega: '2099-10-05T15:00:00.000Z',
    })
    vi.mocked(api.get).mockResolvedValueOnce([listo])
    vi.mocked(api.patch).mockResolvedValueOnce({ ...listo, estado: 'confirmado' })
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar pedido' }))
    const dialogo = screen.getByRole('dialog', { name: 'Pasar TJ-ABC123 a "Confirmado"' })
    expect(api.patch).not.toHaveBeenCalled()
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Pasar a "Confirmado"' }))

    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/pedidos/abc123/estado', {
        estado: 'confirmado',
        confirmarDimensionPersonalizada: false,
      }),
    )
    expect(await screen.findByText(/tj-abc123 pasó a "confirmado"/i)).toBeInTheDocument()
  })

  it('cancelar pide confirmacion y usa el estado cancelado', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123', estado: 'recibido' })])
    vi.mocked(api.patch).mockResolvedValueOnce(pedidoAdmin({ _id: 'abc123', estado: 'cancelado' }))
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: /^Abrir pedido/ }))
      await userEvent.click(screen.getByRole('button', { name: 'Cancelar pedido' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar pedido' }))

    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/pedidos/abc123/estado', { estado: 'cancelado' }),
    )
  })

  it('un rechazo por datos viejos vuelve a leer los pedidos y muestra el estado real', async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123', estado: 'recibido' })])
      .mockResolvedValueOnce([])
    vi.mocked(api.get).mockResolvedValue([pedidoAdmin({ _id: 'abc123', estado: 'cancelado' })])
    vi.mocked(api.post).mockRejectedValueOnce(new ErrorApi('Este pedido ya está cerrado', 409))
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: 'Ya le escribí' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ya le escribí' })).not.toBeInTheDocument())
  })

  it('sin permiso lo dice y quita los datos de la pantalla', async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123', estado: 'recibido' })])
      .mockResolvedValueOnce([pedidoAdmin({ _id: 'def456', estado: 'entregado' })])
    vi.mocked(api.post).mockRejectedValueOnce(new ErrorApi('Acceso denegado', 403))
    renderizar()

    expect(await screen.findByRole('region', { name: 'Cerrados' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ya le escribí' }))

    expect((await screen.findAllByText(/ya no tiene permiso/)).length).toBeGreaterThan(0)
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Cerrados' })).not.toBeInTheDocument()
  })

  it('un rechazo del server se explica en un aviso y la fila no cambia', async () => {
    vi.mocked(api.get).mockResolvedValue([pedidoAdmin({ _id: 'abc123', estado: 'recibido' })])
    vi.mocked(api.post).mockRejectedValueOnce(new ErrorApi('Este pedido ya está cerrado', 409))
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: 'Ya le escribí' }))

    expect(await screen.findByText('Este pedido ya está cerrado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ya le escribí' })).toBeInTheDocument()
  })

  it('un fallo que no es un rechazo del taller no muestra el texto crudo', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123', estado: 'recibido' })])
    vi.mocked(api.post).mockRejectedValueOnce(new ErrorApi('Error 500', 500))
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: 'Ya le escribí' }))

    expect(await screen.findByText('No pudimos actualizar el pedido. Prueba de nuevo.')).toBeInTheDocument()
    expect(screen.queryByText('Error 500')).not.toBeInTheDocument()
  })

  it('con una accion en curso, una segunda en otra fila avisa y no dispara otra peticion', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([
      pedidoAdmin({ _id: 'aaa111', estado: 'recibido' }),
      pedidoAdmin({ _id: 'bbb222', estado: 'recibido' }),
    ])
    vi.mocked(api.post).mockReturnValueOnce(new Promise(() => {}))
    renderizar()

    const botones = await screen.findAllByRole('button', { name: 'Ya le escribí' })
    await userEvent.click(botones[0])
    await userEvent.click(botones[1])

    expect(
      await screen.findByText('Estamos guardando otro cambio. Espera un momento y vuelve a intentarlo.'),
    ).toBeInTheDocument()
    expect(api.post).toHaveBeenCalledTimes(1)
  })

  it('si la lista no carga, explica que hacer sin mostrar el error crudo', async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderizar()

    expect(await screen.findByRole('alert')).toHaveTextContent(/no pudimos cargar los pedidos/i)
    expect(screen.queryByText(/failed to fetch/i)).not.toBeInTheDocument()
  })

  it('el filtro "Sin contactar" deja solo lo que espera un primer mensaje', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([
      pedidoAdmin({ _id: 'aaa111', nombre: 'Topper luna', estado: 'recibido' }),
      pedidoAdmin({ _id: 'bbb222', nombre: 'Blonda grabada', estado: 'en_revision', contactadoEn: '2026-09-28T15:00:00.000Z' }),
    ])
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: 'Sin contactar (1)' }))

    expect(screen.getByText('Topper luna')).toBeInTheDocument()
    expect(screen.queryByText('Blonda grabada')).not.toBeInTheDocument()
  })

  // [Review Focus] un pedido cancelado no ofrece acciones ni cuenta como pendiente
  it('un pedido cancelado no ofrece ninguna accion y no cuenta como sin contactar', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123', estado: 'cancelado' })])
    renderizar()

    expect(await screen.findByRole('button', { name: 'Sin contactar (0)' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ya le escribí' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Registrar acuerdo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument()
  })

  it('si el acuerdo falla tras marcar la cuenta, las otras filas del mismo celular ya la muestran', async () => {
    const uno = pedidoAdmin({ _id: 'abc123' })
    const otro = pedidoAdmin({ _id: 'def456' })
    vi.mocked(api.get).mockResolvedValueOnce([uno, otro])
    vi.mocked(api.patch)
      .mockResolvedValueOnce({ ...uno, cuentaAbierta: true })
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderizar()

    await userEvent.click((await screen.findAllByRole('button', { name: /^Abrir pedido/ }))[0])
    await userEvent.click(screen.getByRole('button', { name: 'Registrar acuerdo' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /cuenta abierta/i }))
    await userEvent.type(screen.getByLabelText('Precio total del pedido'), '90000')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar acuerdo' }))

    // las dos tarjetas y el panel abierto
    await waitFor(() => expect(screen.getAllByText('Cuenta abierta')).toHaveLength(3))
  })

  describe('activos y cerrados', () => {
    function servidor(activos: unknown[], cerrados: unknown[][]) {
      vi.mocked(api.get).mockImplementation(async (ruta: string) => {
        const consulta = new URLSearchParams(ruta.split('?')[1])
        if (consulta.get('grupo') === 'activos') return activos as never
        return (cerrados[Number(consulta.get('pagina')) - 1] ?? []) as never
      })
    }

    const entregados = (desde: number, n: number) =>
      Array.from({ length: n }, (_, i) => pedidoAdmin({ _id: `c${desde + i}`, estado: 'entregado' }))

    it('los cerrados se cargan por paginas, sin repetir filas', async () => {
      // la segunda pagina repite uno: un pedido que se cerro entre tanto corre las paginas
      servidor([pedidoAdmin({ _id: 'activo', estado: 'recibido' })], [entregados(0, 50), entregados(49, 2)])
      renderizar()

      await userEvent.click(await screen.findByRole('button', { name: 'Cargar más pedidos cerrados' }))

      await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(51))
      expect(screen.queryByRole('button', { name: 'Cargar más pedidos cerrados' })).not.toBeInTheDocument()
      expect(api.get).toHaveBeenCalledWith('/pedidos?grupo=cerrados&limite=50&pagina=2')
    })

    it('si los cerrados no cargan, los activos se pueden gestionar y se puede reintentar', async () => {
      let fallar = true
      vi.mocked(api.get).mockImplementation(async (ruta: string) => {
        if (ruta.includes('grupo=activos')) return [pedidoAdmin({ _id: 'activo', estado: 'recibido' })] as never
        if (fallar) throw new TypeError('Failed to fetch')
        return entregados(0, 1) as never
      })
      renderizar()

      expect(await screen.findByRole('article', { name: /ACTIVO/ })).toBeInTheDocument()
      fallar = false
      await userEvent.click(screen.getByRole('button', { name: 'Cargar pedidos cerrados' }))

      expect(await screen.findByText(codigoPedido({ _id: 'c0' }))).toBeInTheDocument()
    })

    it('un pedido que se cierra sale del tablero y pasa a los cerrados', async () => {
      servidor([pedidoAdmin({ _id: 'aaaaaa', estado: 'recibido' })], [[]])
      vi.mocked(api.patch).mockResolvedValueOnce(pedidoAdmin({ _id: 'aaaaaa', estado: 'cancelado' }))
      renderizar()

      await userEvent.click(await screen.findByRole('button', { name: /^Abrir pedido/ }))
      await userEvent.click(screen.getByRole('button', { name: 'Cancelar pedido' }))
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar pedido' }))

      const cerrados = await screen.findByRole('region', { name: 'Cerrados' })
      expect(cerrados).toHaveTextContent(codigoPedido({ _id: 'aaaaaa' }))
      expect(screen.queryByRole('article')).not.toBeInTheDocument()
    })

    it('sin mas paginas no ofrece cargar, y el contador sale de todos los activos', async () => {
      servidor([pedidoAdmin({ _id: 'activo', estado: 'recibido' })], [entregados(0, 2)])
      renderizar()

      expect(await screen.findByRole('button', { name: 'Sin contactar (1)' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Cargar más pedidos cerrados' })).not.toBeInTheDocument()
    })
  })
})
