import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PresentacionProducto } from './PresentacionProducto'
import { api, ErrorApi } from '../../lib/api'
import { leerPixeles } from '../../lib/canvasLamina'
import type { Producto } from '../../types'

vi.mock('../../lib/api', async (original) => ({
  ...(await original<typeof import('../../lib/api')>()),
  api: { patch: vi.fn() },
}))

// jsdom no tiene canvas: la foto de prueba son 6 pixeles blancos, 3 azules y 1 rojo en una fila
vi.mock('../../lib/canvasLamina', () => ({ leerPixeles: vi.fn(), medirTitulo: (t: string, tam: number) => t.length * tam * 0.55 }))

const BLANCO = [240, 240, 236, 255]
const AZUL = [21, 43, 144, 255]
const ROJO = [181, 10, 17, 255]
const FOTO = {
  ancho: 10,
  alto: 1,
  datos: new Uint8ClampedArray([...Array(6).fill(BLANCO), ...Array(3).fill(AZUL), ROJO].flat()),
}

const FOTO_URL = 'https://res.cloudinary.test/blondas.jpg'

const producto = (parcial: Partial<Producto> = {}) =>
  ({
    _id: 'p1',
    nombre: 'Blondas con tu logo',
    imagenes: [FOTO_URL],
    precio: { unitario: null, escalas: [{ cantidadMinima: 12, precioUnitario: 1500 }] },
    ...parcial,
  }) as Producto

const lamina = () => screen.getByRole('figure', { name: 'Lámina de Blondas con tu logo' })
const guardar = () => screen.getByRole('button', { name: 'Guardar color' })

async function abrir(parcial: Partial<Producto> = {}) {
  const onColor = vi.fn()
  const onCerrar = vi.fn()
  const onFotoCambiada = vi.fn()
  render(
    <PresentacionProducto producto={producto(parcial)} onColor={onColor} onFotoCambiada={onFotoCambiada} onCerrar={onCerrar} />,
  )
  if (parcial.imagenes?.length !== 0) await screen.findByRole('button', { name: 'Color #B50A11' })
  return { onColor, onCerrar, onFotoCambiada }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(leerPixeles).mockResolvedValue(FOTO)
  vi.mocked(api.patch).mockResolvedValue({} as never)
})

describe('PresentacionProducto', () => {
  it('arma la lamina con la foto, el nombre, el precio y el color predominante', async () => {
    await abrir()

    expect(lamina()).toHaveStyle({ backgroundColor: '#152B90' })
    expect(lamina()).toHaveTextContent('Blondas con tu logo')
    expect(lamina()).toHaveTextContent('desde · mínimo 12 unidades')
    expect(lamina()).toHaveTextContent('$1.500')
    expect(screen.getByText('Automático: el predominante de la foto')).toBeInTheDocument()
    expect(guardar()).toBeDisabled()
  })

  it('elegir una muestra cambia la lamina y solo se guarda al confirmarlo', async () => {
    const { onColor } = await abrir()

    await userEvent.click(screen.getByRole('button', { name: 'Color #B50A11' }))
    expect(lamina()).toHaveStyle({ backgroundColor: '#B50A11' })
    expect(api.patch).not.toHaveBeenCalled()

    await userEvent.click(guardar())
    expect(api.patch).toHaveBeenCalledWith('/productos/p1', { colorLamina: '#B50A11', fotoPrincipal: FOTO_URL })
    expect(onColor).toHaveBeenCalledWith('#B50A11', FOTO_URL)
  })

  it('un producto con color guardado puede volver al automatico', async () => {
    const { onColor } = await abrir({ colorLamina: '#B50A11' })
    expect(lamina()).toHaveStyle({ backgroundColor: '#B50A11' })
    expect(screen.getByText('Elegido a mano')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Volver al color automático' }))
    expect(lamina()).toHaveStyle({ backgroundColor: '#152B90' })
    await userEvent.click(guardar())

    expect(api.patch).toHaveBeenCalledWith('/productos/p1', { colorLamina: null, fotoPrincipal: FOTO_URL })
    expect(onColor).toHaveBeenCalledWith(null, FOTO_URL)
  })

  it('acepta un color libre escrito, solo cuando esta completo', async () => {
    await abrir()
    const codigo = screen.getByLabelText('Código del color')

    await userEvent.clear(codigo)
    await userEvent.type(codigo, '#70ce')
    expect(lamina()).toHaveStyle({ backgroundColor: '#152B90' })
    await userEvent.type(codigo, 'cc')

    expect(lamina()).toHaveStyle({ backgroundColor: '#70CECC' })
    expect(screen.getByText('Elegido libremente')).toBeInTheDocument()
    expect(screen.getByText(/Texto oscuro, contraste/)).toBeInTheDocument()
  })

  it('acepta un color libre del selector del navegador', async () => {
    await abrir()

    fireEvent.input(screen.getByLabelText('Libre'), { target: { value: '#f6c21b' } })

    expect(lamina()).toHaveStyle({ backgroundColor: '#F6C21B' })
  })

  it('con el gotero toma el color del punto tocado en la foto', async () => {
    await abrir()

    await userEvent.click(screen.getByRole('button', { name: 'Gotero' }))
    const foto = screen.getByRole('button', { name: 'Tomar el color de este punto de la foto' })
    foto.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 10 }) as DOMRect
    fireEvent.click(foto, { clientX: 95, clientY: 5, detail: 1 })

    expect(lamina()).toHaveStyle({ backgroundColor: '#B50A11' })
    expect(screen.getByText('Tomado con el gotero')).toBeInTheDocument()
  })

  it('si no puede leer la foto lo dice y usa el morado de la marca', async () => {
    vi.mocked(leerPixeles).mockRejectedValue(new Error('tainted'))
    render(<PresentacionProducto producto={producto()} onColor={vi.fn()} onFotoCambiada={vi.fn()} onCerrar={vi.fn()} />)

    expect(await screen.findByText(/No pudimos leer el color de la foto/)).toBeInTheDocument()
    expect(lamina()).toHaveStyle({ backgroundColor: '#853DA2' })
    expect(screen.getByRole('button', { name: 'Gotero' })).toBeDisabled()
  })

  it('sin foto ofrece los colores de la marca y no el gotero', async () => {
    await abrir({ imagenes: [] })

    expect(screen.getByText('Automático: el morado de la marca')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Color #F6C21B' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Gotero' })).not.toBeInTheDocument()
    expect(leerPixeles).not.toHaveBeenCalled()
  })

  it('si guardar falla lo dice y conserva el color elegido', async () => {
    vi.mocked(api.patch).mockRejectedValueOnce(new Error('Sin conexión'))
    const { onColor } = await abrir()

    await userEvent.click(screen.getByRole('button', { name: 'Color #B50A11' }))
    await userEvent.click(guardar())

    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión')
    expect(lamina()).toHaveStyle({ backgroundColor: '#B50A11' })
    expect(onColor).not.toHaveBeenCalled()
    await waitFor(() => expect(guardar()).toBeEnabled())
  })

  it('sin foto, guarda el color diciendo que no hay foto', async () => {
    await abrir({ imagenes: [] })

    await userEvent.click(screen.getByRole('button', { name: 'Color #F6C21B' }))
    await userEvent.click(guardar())

    expect(api.patch).toHaveBeenCalledWith('/productos/p1', { colorLamina: '#F6C21B', fotoPrincipal: null })
  })

  it('si la foto principal ya es otra, descarta el color probado y pide recargar', async () => {
    vi.mocked(api.patch).mockRejectedValueOnce(new ErrorApi('La foto principal cambió mientras elegías el color.', 409))
    const { onColor, onFotoCambiada } = await abrir()

    await userEvent.click(screen.getByRole('button', { name: 'Color #B50A11' }))
    await userEvent.click(guardar())

    expect(onFotoCambiada).toHaveBeenCalledWith('La foto principal cambió mientras elegías el color.')
    expect(onColor).not.toHaveBeenCalled()
    expect(lamina()).toHaveStyle({ backgroundColor: '#152B90' })
    expect(guardar()).toBeDisabled()
  })

  it('cerrar vuelve a la lista', async () => {
    const { onCerrar } = await abrir()

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))

    expect(onCerrar).toHaveBeenCalled()
  })
})
