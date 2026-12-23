import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AdminCatalogoPage } from './AdminCatalogoPage'
import { api, ErrorApi } from '../../lib/api'
import type { Categoria, Producto } from '../../types'

vi.mock('../../lib/api', async (original) => ({
  ...(await original<typeof import('../../lib/api')>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const categoria = (parcial: Partial<Categoria>): Categoria => ({
  _id: 'cat-toppers',
  nombre: 'Cumpleaños',
  descripcion: '',
  familia: 'toppers',
  dimensionesBase: [],
  activo: true,
  ...parcial,
})

const toppers = categoria({})
const stickers = categoria({ _id: 'cat-stickers', nombre: 'Stickers', familia: 'superficies' })

const creado = (parcial: object): Producto =>
  ({ _id: 'p1', nombre: 'Creado', descripcionTecnica: '', categoria: 'cat-toppers', especificacionesTecnicas: {}, imagenes: [], activo: true, ...parcial }) as unknown as Producto

async function abrir() {
  render(<AdminCatalogoPage />)
  return screen.findByLabelText('Categoría')
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.get).mockImplementation(async (ruta: string) => (ruta === '/categorias' ? [toppers, stickers] : []) as never)
})

describe('AdminCatalogoPage: precio', () => {
  it('crea un producto con precio unitario, leyendo el punto como separador de miles', async () => {
    vi.mocked(api.post).mockResolvedValueOnce(creado({ precio: { unitario: 45000, escalas: [] } }))
    await userEvent.selectOptions(await abrir(), 'cat-toppers')
    await userEvent.type(screen.getByLabelText('Nombre', { selector: '#producto-nombre' }), 'Topper')
    await userEvent.type(screen.getByLabelText('Precio unitario (pesos)'), '45.000')
    await userEvent.click(screen.getByRole('button', { name: 'Crear producto' }))

    expect(api.post).toHaveBeenCalledWith('/productos', expect.objectContaining({ precio: { unitario: 45000, escalas: [] } }))
    // la lista muestra la categoria y el precio del recien creado, aunque el servidor devuelva solo el id
    expect(await screen.findByText(/Toppers \/ Cumpleaños · \$45\.000/)).toBeInTheDocument()
  })

  it.each(['', '0', '45,5', '45.5', 'mil'])('no envia un precio "%s"', async (precio) => {
    await userEvent.selectOptions(await abrir(), 'cat-toppers')
    await userEvent.type(screen.getByLabelText('Nombre', { selector: '#producto-nombre' }), 'Topper')
    if (precio) await userEvent.type(screen.getByLabelText('Precio unitario (pesos)'), precio)
    await userEvent.click(screen.getByRole('button', { name: 'Crear producto' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Escribe el precio en pesos')
    expect(api.post).not.toHaveBeenCalled()
  })

  it('en superficies pide precio por escalas', async () => {
    vi.mocked(api.post).mockResolvedValueOnce(creado({ categoria: 'cat-stickers', precio: { unitario: null, escalas: [] } }))
    await userEvent.selectOptions(await abrir(), 'cat-stickers')
    await userEvent.type(screen.getByLabelText('Nombre', { selector: '#producto-nombre' }), 'Sticker')
    expect(screen.queryByLabelText('Precio unitario (pesos)')).not.toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Precio por unidad (pesos)'), '900')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar escala' }))
    await userEvent.type(screen.getAllByLabelText('Desde (unidades)')[1], '50')
    await userEvent.type(screen.getAllByLabelText('Precio por unidad (pesos)')[1], '700')
    await userEvent.click(screen.getByRole('button', { name: 'Crear producto' }))

    expect(api.post).toHaveBeenCalledWith(
      '/productos',
      expect.objectContaining({
        precio: { unitario: null, escalas: [{ cantidadMinima: 12, precioUnitario: 900 }, { cantidadMinima: 50, precioUnitario: 700 }] },
      }),
    )
  })

  it('en superficies no acepta una escala de menos de 12 unidades', async () => {
    await userEvent.selectOptions(await abrir(), 'cat-stickers')
    await userEvent.type(screen.getByLabelText('Nombre', { selector: '#producto-nombre' }), 'Sticker')
    await userEvent.clear(screen.getByLabelText('Desde (unidades)'))
    await userEvent.type(screen.getByLabelText('Desde (unidades)'), '6')
    await userEvent.type(screen.getByLabelText('Precio por unidad (pesos)'), '900')
    await userEvent.click(screen.getByRole('button', { name: 'Crear producto' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('12 unidades')
    expect(api.post).not.toHaveBeenCalled()
  })

  it('muestra el mensaje del servidor cuando rechaza el producto', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new ErrorApi('El nombre necesita al menos 2 caracteres.', 400))
    await userEvent.selectOptions(await abrir(), 'cat-toppers')
    await userEvent.type(screen.getByLabelText('Nombre', { selector: '#producto-nombre' }), '   ')
    await userEvent.type(screen.getByLabelText('Precio unitario (pesos)'), '1000')
    await userEvent.click(screen.getByRole('button', { name: 'Crear producto' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('El nombre necesita al menos 2 caracteres.')
  })
})

describe('AdminCatalogoPage: categorias', () => {
  const fila = () => screen.getByRole('listitem', { name: 'Cumpleaños' })

  it('oculta una categoria y permite volver a mostrarla', async () => {
    vi.mocked(api.patch).mockResolvedValue({} as never)
    await abrir()

    await userEvent.click(within(fila()).getByRole('button', { name: 'Ocultar' }))
    expect(api.patch).toHaveBeenLastCalledWith('/categorias/cat-toppers', { activo: false })
    expect(within(fila()).getByText('Oculta')).toBeInTheDocument()

    await userEvent.click(within(fila()).getByRole('button', { name: 'Mostrar' }))
    expect(api.patch).toHaveBeenLastCalledWith('/categorias/cat-toppers', { activo: true })
    expect(within(fila()).getByText('Activa')).toBeInTheDocument()
  })

  it('si no se puede ocultar, lo dice y la deja como estaba', async () => {
    vi.mocked(api.patch).mockRejectedValueOnce(new ErrorApi('Categoría no encontrada', 404))
    await abrir()

    await userEvent.click(within(fila()).getByRole('button', { name: 'Ocultar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Categoría no encontrada')
    expect(within(fila()).getByText('Activa')).toBeInTheDocument()
  })
})

describe('AdminCatalogoPage: productos antiguos', () => {
  const antiguo = (nombre: string, precio: unknown) => creado({ _id: nombre, nombre, categoria: toppers, precio })

  function conProductos(...productos: Producto[]) {
    vi.mocked(api.get).mockImplementation(async (ruta: string) => (ruta === '/categorias' ? [toppers, stickers] : productos) as never)
  }

  const fila = (nombre: string) => screen.getByText(nombre).closest('li') as HTMLElement

  it.each([
    ['sin precio', undefined, 'Precio a consultar'],
    ['con precio nulo', null, 'Precio a consultar'],
    ['con precio vacio', {}, 'Precio a consultar'],
    ['con unitario y sin escalas', { unitario: 45000 }, '$45.000'],
    ['con unitario y escalas vacias', { unitario: 45000, escalas: [] }, '$45.000'],
    ['con escalas y sin unitario', { escalas: [{ cantidadMinima: 12, precioUnitario: 900 }] }, 'Desde $900 c/u (mín. 12 unidades)'],
  ])('lista un producto %s', async (_caso, precio, esperado) => {
    conProductos(antiguo('Antiguo', precio))
    await abrir()

    expect(fila('Antiguo')).toHaveTextContent(`Toppers / Cumpleaños · ${esperado}`)
  })

  it('permite desactivar un producto sin precio', async () => {
    conProductos(antiguo('Antiguo', undefined))
    vi.mocked(api.patch).mockResolvedValue({} as never)
    await abrir()

    await userEvent.click(within(fila('Antiguo')).getByRole('button', { name: 'Desactivar' }))

    expect(api.patch).toHaveBeenCalledWith('/productos/Antiguo', { activo: false })
    expect(within(fila('Antiguo')).getByRole('button', { name: 'Activar' })).toBeInTheDocument()
  })
})
