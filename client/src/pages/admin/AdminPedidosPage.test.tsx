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

    expect(await screen.findByText(codigoPedido({ _id: 'abc123' }))).toBeInTheDocument()
  })

  it('la respuesta de "Ya le escribí" con forma antigua tampoco rompe la fila', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123', estado: 'recibido' })])
    vi.mocked(api.post).mockResolvedValueOnce(antiguo(pedidoAdmin({ _id: 'abc123', estado: 'en_revision' })))
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: 'Ya le escribí' }))

    expect(await screen.findByText(/tj-abc123 marcado como contactado/i)).toBeInTheDocument()
    expect(screen.getByText(codigoPedido({ _id: 'abc123' }))).toBeInTheDocument()
  })

  it('muestra la columna Código con el mismo codigo que ve el cliente', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123' })])
    renderizar()

    await waitFor(() => expect(screen.getByText('Código')).toBeInTheDocument())
    expect(screen.getByText(codigoPedido({ _id: 'abc123' }))).toBeInTheDocument()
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

  // [Review Focus] el boton se deshabilita y el motivo queda a la vista, no se descubre al fallar
  it('confirmar sin acuerdo completo queda deshabilitado y dice que falta', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123', estado: 'en_revision' })])
    renderizar()

    const avanzar = await screen.findByRole('button', { name: '→ Confirmado' })
    expect(avanzar).toBeDisabled()
    expect(
      screen.getByText('Falta: marcar que ya hablaste con el cliente, la fecha de entrega acordada'),
    ).toBeInTheDocument()
    expect(avanzar).toHaveAccessibleDescription(/falta: marcar que ya hablaste/i)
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

    await userEvent.click(await screen.findByRole('button', { name: '→ Confirmado' }))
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

    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }))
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
    vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123', estado: 'recibido' })])
    vi.mocked(api.post).mockRejectedValueOnce(new ErrorApi('Acceso denegado', 403))
    renderizar()

    await userEvent.click(await screen.findByRole('button', { name: 'Ya le escribí' }))

    expect((await screen.findAllByText(/ya no tiene permiso/)).length).toBeGreaterThan(0)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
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

    await userEvent.click((await screen.findAllByRole('button', { name: 'Registrar acuerdo' }))[0])
    await userEvent.click(screen.getByRole('checkbox', { name: /cuenta abierta/i }))
    await userEvent.type(screen.getByLabelText('Precio total del pedido'), '90000')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar acuerdo' }))

    await waitFor(() => expect(screen.getAllByText('Cuenta abierta')).toHaveLength(2))
  })

  describe('columna fija de estado y acción', () => {
    // la columna va fija sobre el resto de la tabla: un control fuera de ella puede quedar tapado al recibir el foco
    it('reune el estado y todas las acciones de la fila, incluido el acuerdo', async () => {
      vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123', estado: 'recibido' })])
      renderizar()

      const celda = (await screen.findByRole('button', { name: 'Registrar acuerdo' })).closest('td')!
      expect(screen.getByRole('columnheader', { name: 'Estado y acción' })).toBeInTheDocument()
      expect(celda).toHaveTextContent('Recibido')
      for (const nombre of ['Ya le escribí', '→ En revisión', 'Cancelar pedido']) {
        expect(within(celda).getByRole('button', { name: nombre })).toBeInTheDocument()
      }
    })

    it('al llegar con el teclado, el control se trae entero a la vista', async () => {
      const traer = vi.spyOn(Element.prototype, 'scrollIntoView')
      vi.mocked(api.get).mockResolvedValueOnce([pedidoAdmin({ _id: 'abc123' })])
      renderizar()

      const enlace = await screen.findByRole('link', { name: 'Escribir por WhatsApp a Laura' })
      screen.getByRole('button', { name: /^Vencidas/ }).focus()
      await userEvent.tab()

      expect(enlace).toHaveFocus()
      expect(traer).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' })
      expect(traer.mock.contexts[0]).toBe(enlace)
      traer.mockRestore()
    })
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

      await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(1 + 1 + 51))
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

      expect(await screen.findByText(codigoPedido({ _id: 'activo' }))).toBeInTheDocument()
      fallar = false
      await userEvent.click(screen.getByRole('button', { name: 'Cargar pedidos cerrados' }))

      expect(await screen.findByText(codigoPedido({ _id: 'c0' }))).toBeInTheDocument()
    })

    it('un pedido que se cierra pasa debajo de los activos', async () => {
      const antes = [pedidoAdmin({ _id: 'aaaaaa', estado: 'recibido' }), pedidoAdmin({ _id: 'bbbbbb', estado: 'recibido' })]
      servidor(antes, [[]])
      vi.mocked(api.patch).mockResolvedValueOnce(pedidoAdmin({ _id: 'aaaaaa', estado: 'cancelado' }))
      renderizar()

      await userEvent.click((await screen.findAllByRole('button', { name: 'Cancelar pedido' }))[0])
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar pedido' }))

      await waitFor(() => expect(screen.getAllByRole('row')[2]).toHaveTextContent(codigoPedido({ _id: 'aaaaaa' })))
    })

    it('sin mas paginas no ofrece cargar, y el contador sale de todos los activos', async () => {
      servidor([pedidoAdmin({ _id: 'activo', estado: 'recibido' })], [entregados(0, 2)])
      renderizar()

      expect(await screen.findByRole('button', { name: 'Sin contactar (1)' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Cargar más pedidos cerrados' })).not.toBeInTheDocument()
    })
  })
})
