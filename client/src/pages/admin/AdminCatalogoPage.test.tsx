import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AdminCatalogoPage } from './AdminCatalogoPage'
import { api, ErrorApi } from '../../lib/api'
import type { Categoria, Producto } from '../../types'

vi.mock('../../lib/api', async (original) => ({
  ...(await original<typeof import('../../lib/api')>()),
  api: { get: vi.fn(), post: vi.fn(), postForm: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

// la reduccion usa canvas, que jsdom no tiene: aqui la foto pasa tal cual
vi.mock('../../lib/comprimirImagen', async (original) => ({
  ...(await original<typeof import('../../lib/comprimirImagen')>()),
  comprimirImagen: vi.fn(async (archivo: File) => archivo),
}))

// jsdom no tiene canvas: la foto de la lamina es toda azul
vi.mock('../../lib/canvasLamina', () => ({
  leerPixeles: vi.fn(async () => ({ ancho: 1, alto: 1, datos: new Uint8ClampedArray([21, 43, 144, 255]) })),
  medirTitulo: (t: string, tam: number) => t.length * tam * 0.55,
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

    await userEvent.type(screen.getByLabelText('Precio c/u'), '900')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar escala' }))
    await userEvent.type(screen.getAllByLabelText('Desde')[1], '50')
    await userEvent.type(screen.getAllByLabelText('Precio c/u')[1], '700')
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
    await userEvent.clear(screen.getByLabelText('Desde'))
    await userEvent.type(screen.getByLabelText('Desde'), '6')
    await userEvent.type(screen.getByLabelText('Precio c/u'), '900')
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

describe('AdminCatalogoPage: editar un producto', () => {
  const topper = {
    _id: 'p1',
    nombre: 'Topper dorado',
    descripcionTecnica: 'Acrílico 3 mm',
    categoria: toppers,
    especificacionesTecnicas: { material: 'acrilico' },
    imagenes: [],
    precio: { unitario: 45000, escalas: [] },
    activo: true,
  } as unknown as Producto
  const sticker = {
    ...topper,
    _id: 'p2',
    nombre: 'Sticker',
    categoria: stickers,
    precio: { unitario: null, escalas: [{ cantidadMinima: 12, precioUnitario: 900 }] },
  } as unknown as Producto

  beforeEach(() => {
    vi.mocked(api.get).mockImplementation(async (ruta: string) => (ruta === '/categorias' ? [toppers, stickers] : [topper, sticker]) as never)
  })

  async function editar(nombre: string) {
    render(<AdminCatalogoPage />)
    const fila = await screen.findByRole('listitem', { name: nombre })
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }))
    return within(screen.getByRole('form', { name: `Editar ${nombre}` }))
  }

  it('llega con los datos guardados y cambia el precio enviando solo el precio', async () => {
    vi.mocked(api.patch).mockResolvedValueOnce({ ...topper, categoria: 'cat-toppers', precio: { unitario: 50000, escalas: [] } })
    const form = await editar('Topper dorado')
    expect(form.getByLabelText('Nombre')).toHaveValue('Topper dorado')
    expect(form.getByLabelText('Valor de la especificación')).toHaveValue('acrilico')
    const precio = form.getByLabelText('Precio unitario (pesos)')
    expect(precio).toHaveValue('45.000')

    await userEvent.clear(precio)
    await userEvent.type(precio, '50.000')
    await userEvent.click(form.getByRole('button', { name: 'Guardar cambios' }))

    expect(api.patch).toHaveBeenCalledWith('/productos/p1', {
      precio: { unitario: 50000, escalas: [] },
      precioAnterior: { unitario: 45000, escalas: [] },
    })
    // vuelve a la fila, con la categoria intacta y el precio nuevo
    expect(await screen.findByText(/Toppers \/ Cumpleaños · \$50\.000/)).toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Topper dorado' })).getByRole('button', { name: 'Editar' })).toHaveFocus()
  })

  it('en superficies edita las escalas', async () => {
    vi.mocked(api.patch).mockResolvedValueOnce({ ...sticker, categoria: 'cat-stickers' })
    const form = await editar('Sticker')
    await userEvent.click(form.getByRole('button', { name: 'Agregar escala' }))
    await userEvent.type(form.getAllByLabelText('Desde')[1], '50')
    await userEvent.type(form.getAllByLabelText('Precio c/u')[1], '700')
    await userEvent.click(form.getByRole('button', { name: 'Guardar cambios' }))

    expect(api.patch).toHaveBeenCalledWith('/productos/p2', {
      precio: { unitario: null, escalas: [{ cantidadMinima: 12, precioUnitario: 900 }, { cantidadMinima: 50, precioUnitario: 700 }] },
      precioAnterior: expect.any(Object),
    })
  })

  it('cancelar, o guardar sin tocar nada, no envia peticiones', async () => {
    let form = await editar('Topper dorado')
    await userEvent.type(form.getByLabelText('Nombre'), ' nuevo')
    await userEvent.click(form.getByRole('button', { name: 'Cancelar' }))
    const fila = screen.getByRole('listitem', { name: 'Topper dorado' })

    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }))
    form = within(screen.getByRole('form', { name: 'Editar Topper dorado' }))
    expect(form.getByLabelText('Nombre')).toHaveValue('Topper dorado')
    await userEvent.click(form.getByRole('button', { name: 'Guardar cambios' }))

    expect(api.patch).not.toHaveBeenCalled()
    expect(screen.queryByRole('form', { name: 'Editar Topper dorado' })).not.toBeInTheDocument()
  })

  it('si el servidor rechaza el cambio, muestra el motivo y conserva lo escrito', async () => {
    vi.mocked(api.patch).mockRejectedValueOnce(new ErrorApi('El nombre necesita al menos 2 caracteres.', 400))
    const form = await editar('Topper dorado')
    await userEvent.clear(form.getByLabelText('Nombre'))
    await userEvent.type(form.getByLabelText('Nombre'), 'x')
    await userEvent.click(form.getByRole('button', { name: 'Guardar cambios' }))

    expect(await form.findByRole('alert')).toHaveTextContent('al menos 2 caracteres')
    expect(form.getByLabelText('Nombre')).toHaveValue('x')
  })
})

describe('AdminCatalogoPage: fotos', () => {
  const A = 'https://res.cloudinary.test/a.jpg'
  const B = 'https://res.cloudinary.test/b.jpg'
  const topper = {
    _id: 'p1',
    nombre: 'Topper',
    descripcionTecnica: '',
    categoria: toppers,
    especificacionesTecnicas: {},
    imagenes: [A, B],
    precio: { unitario: 1000, escalas: [] },
    activo: true,
  } as unknown as Producto

  beforeEach(() => {
    vi.mocked(api.get).mockImplementation(async (ruta: string) => (ruta === '/categorias' ? [toppers] : [topper]) as never)
  })

  async function editar() {
    render(<AdminCatalogoPage />)
    const fila = await screen.findByRole('listitem', { name: 'Topper' })
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }))
    return within(screen.getByRole('form', { name: 'Editar Topper' }))
  }

  const foto = (nombre: string) => new File(['x'], nombre, { type: 'image/jpeg' })

  it('la vista Presentacion guarda el color sin perder lo escrito en Editar', async () => {
    vi.mocked(api.patch).mockResolvedValueOnce({ ...topper, colorLamina: '#F6C21B' })
    const form = await editar()
    await userEvent.type(form.getByLabelText('Nombre'), ' dorado')

    await userEvent.click(screen.getByRole('button', { name: 'Presentación' }))
    const codigo = await screen.findByLabelText('Código del color')
    await userEvent.clear(codigo)
    await userEvent.type(codigo, '#F6C21B')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar color' }))

    expect(api.patch).toHaveBeenCalledWith('/productos/p1', { colorLamina: '#F6C21B', fotoPrincipal: A })
    expect(await screen.findByText('Elegido a mano')).toBeInTheDocument()

    await userEvent.click(within(screen.getByRole('group', { name: 'Vista del producto' })).getByRole('button', { name: 'Editar' }))
    expect(form.getByLabelText('Nombre')).toHaveValue('Topper dorado')
  })

  it('al cambiar la foto principal el color vuelve al automatico, como en el servidor', async () => {
    vi.mocked(api.get).mockImplementation(async (ruta: string) =>
      (ruta === '/categorias' ? [toppers] : [{ ...topper, colorLamina: '#F6C21B' }]) as never,
    )
    vi.mocked(api.patch).mockResolvedValueOnce({ ...topper, imagenes: [B, A] })
    const form = await editar()

    await userEvent.click(form.getByRole('button', { name: 'Ver foto 2' }))
    await userEvent.click(form.getByRole('button', { name: 'Hacer principal' }))
    await userEvent.click(screen.getByRole('button', { name: 'Presentación' }))

    expect(await screen.findByText('Automático: el predominante de la foto')).toBeInTheDocument()
  })

  async function presentarConColor(color: string) {
    await userEvent.click(screen.getByRole('button', { name: 'Presentación' }))
    const codigo = await screen.findByLabelText('Código del color')
    await userEvent.clear(codigo)
    await userEvent.type(codigo, color)
    await userEvent.click(screen.getByRole('button', { name: 'Guardar color' }))
  }

  it('si otra persona cambio la principal, trae la actual, avisa y conserva lo escrito en Editar', async () => {
    const C = 'https://res.cloudinary.test/c.jpg'
    vi.mocked(api.patch).mockRejectedValueOnce(new ErrorApi('La foto principal cambió mientras elegías el color.', 409))
    const form = await editar()
    await userEvent.type(form.getByLabelText('Nombre'), ' dorado')
    vi.mocked(api.get).mockResolvedValueOnce({ ...topper, imagenes: [C], colorLamina: null })

    await presentarConColor('#F6C21B')

    expect(api.get).toHaveBeenLastCalledWith('/productos/p1')
    expect(await screen.findByRole('alert')).toHaveTextContent('La foto principal cambió')
    const lamina = screen.getByRole('figure', { name: 'Lámina de Topper' })
    expect(within(lamina).getByRole('img', { name: 'Topper' })).toHaveAttribute('src', C)
    expect(await screen.findByText('Automático: el predominante de la foto')).toBeInTheDocument()
    expect(api.patch).toHaveBeenCalledTimes(1)
    expect(form.getByLabelText('Nombre')).toHaveValue('Topper dorado')
  })

  it('si ademas no se puede recargar, dice que hay que volver a abrir el producto', async () => {
    vi.mocked(api.patch).mockRejectedValueOnce(new ErrorApi('La foto principal cambió.', 409))
    await editar()
    vi.mocked(api.get).mockRejectedValueOnce(new TypeError('sin red'))

    await presentarConColor('#F6C21B')

    expect(await screen.findByRole('alert')).toHaveTextContent('Cierra y vuelve a abrir el producto')
  })

  it('una respuesta tardia no pinta el color viejo sobre la foto nueva', async () => {
    let responder: (p: Producto) => void = () => undefined
    vi.mocked(api.patch)
      .mockImplementationOnce(() => new Promise((resolve) => (responder = resolve as (p: Producto) => void)))
      .mockResolvedValueOnce({ ...topper, imagenes: [B, A] })
    const form = await editar()
    await presentarConColor('#F6C21B')

    await userEvent.click(within(screen.getByRole('group', { name: 'Vista del producto' })).getByRole('button', { name: 'Editar' }))
    await userEvent.click(form.getByRole('button', { name: 'Ver foto 2' }))
    await userEvent.click(form.getByRole('button', { name: 'Hacer principal' }))
    await act(async () => responder(topper))
    await userEvent.click(screen.getByRole('button', { name: 'Presentación' }))

    expect(await screen.findByText('Automático: el predominante de la foto')).toBeInTheDocument()
  })

  it('sube cada foto por separado y muestra como quedaron', async () => {
    const C = 'https://res.cloudinary.test/c.jpg'
    vi.mocked(api.postForm).mockResolvedValueOnce({ ...topper, imagenes: [A, B, C] })
    vi.mocked(api.postForm).mockRejectedValueOnce(new ErrorApi('No pudimos procesar una de tus imágenes.', 400))
    const form = await editar()
    await userEvent.upload(form.getByTestId('selector-fotos'), [foto('uno.jpg'), foto('dos.jpg')])

    await userEvent.click(await form.findByRole('button', { name: 'Ver foto 3' }))
    expect(form.getByRole('img', { name: 'Foto 3 de Topper' })).toHaveAttribute('src', C)
    expect(api.postForm).toHaveBeenCalledTimes(2)
    expect(api.postForm).toHaveBeenCalledWith('/productos/p1/fotos', expect.any(FormData))
    expect(await form.findByRole('alert')).toHaveTextContent('dos.jpg: No pudimos procesar')
  })

  it('cambia la principal y quita una foto tras confirmar', async () => {
    vi.mocked(api.patch).mockResolvedValueOnce({ ...topper, imagenes: [B, A] }).mockResolvedValueOnce({ ...topper, imagenes: [B] })
    vi.spyOn(window, 'confirm').mockReturnValueOnce(true)
    const form = await editar()

    await userEvent.click(form.getByRole('button', { name: 'Ver foto 2' }))
    await userEvent.click(form.getByRole('button', { name: 'Hacer principal' }))
    expect(api.patch).toHaveBeenLastCalledWith('/productos/p1/fotos', { accion: 'principal', url: B })

    await userEvent.click(form.getByRole('button', { name: 'Ver foto 2' }))
    await userEvent.click(form.getByRole('button', { name: 'Quitar foto' }))
    expect(api.patch).toHaveBeenLastCalledWith('/productos/p1/fotos', { accion: 'quitar', url: A })
    expect(form.getByRole('img', { name: 'Foto 1 de Topper' })).toHaveAttribute('src', B)
  })

  it('si otra persona cambio las fotos, avisa y muestra las actuales', async () => {
    const C = 'https://res.cloudinary.test/c.jpg'
    vi.mocked(api.patch).mockRejectedValueOnce(new ErrorApi('Las fotos cambiaron desde que abriste este producto.', 409))
    const form = await editar()
    vi.mocked(api.get).mockResolvedValueOnce({ ...topper, imagenes: [C] })
    await userEvent.click(form.getByRole('button', { name: 'Ver foto 2' }))
    await userEvent.click(form.getByRole('button', { name: 'Hacer principal' }))

    expect(await form.findByRole('alert')).toHaveTextContent('Las fotos cambiaron')
    expect(api.get).toHaveBeenLastCalledWith('/productos/p1')
    expect(form.getByRole('img', { name: 'Foto 1 de Topper' })).toHaveAttribute('src', C)
  })

  it('despues de crear un producto ofrece subir sus fotos', async () => {
    vi.mocked(api.post).mockResolvedValueOnce(creado({ _id: 'p9', nombre: 'Nuevo', precio: { unitario: 500, escalas: [] } }))
    render(<AdminCatalogoPage />)
    await userEvent.selectOptions(await screen.findByLabelText('Categoría'), 'cat-toppers')
    await userEvent.type(screen.getByLabelText('Nombre', { selector: '#producto-nombre' }), 'Nuevo')
    await userEvent.type(screen.getByLabelText('Precio unitario (pesos)'), '500')
    await userEvent.click(screen.getByRole('button', { name: 'Crear producto' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Agregar sus fotos' }))

    expect(screen.getByRole('form', { name: 'Editar Nuevo' })).toBeInTheDocument()
  })
})

describe('AdminCatalogoPage: editar un producto con precio antiguo', () => {
  const base = {
    _id: 'p1',
    nombre: 'Viejo',
    descripcionTecnica: '',
    especificacionesTecnicas: {},
    imagenes: [],
    activo: true,
  }
  const escala = { cantidadMinima: 12, precioUnitario: 900 }

  async function editar(precio: unknown, categoriaDe: Categoria = toppers) {
    const producto = { ...base, categoria: categoriaDe, precio } as unknown as Producto
    vi.mocked(api.get).mockImplementation(async (ruta: string) => (ruta === '/categorias' ? [toppers, stickers] : [producto]) as never)
    vi.mocked(api.patch).mockImplementation(async (_ruta, cuerpo) => ({ ...producto, ...(cuerpo as object) }) as never)
    render(<AdminCatalogoPage />)
    const fila = await screen.findByRole('listitem', { name: 'Viejo' })
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }))
    return within(screen.getByRole('form', { name: 'Editar Viejo' }))
  }

  it.each([
    ['sin precio', undefined],
    ['precio nulo', null],
    ['precio vacio', {}],
  ])('%s: corrige el nombre sin precio y permite ponerlo', async (_caso, precio) => {
    let form = await editar(precio)
    expect(form.getByLabelText('Precio unitario (pesos)')).toHaveValue('')
    await userEvent.type(form.getByLabelText('Nombre'), ' 2')
    await userEvent.click(form.getByRole('button', { name: 'Guardar cambios' }))
    expect(api.patch).toHaveBeenLastCalledWith('/productos/p1', { nombre: 'Viejo 2' })

    await userEvent.click(within(await screen.findByRole('listitem', { name: 'Viejo 2' })).getByRole('button', { name: 'Editar' }))
    form = within(screen.getByRole('form', { name: 'Editar Viejo 2' }))
    await userEvent.type(form.getByLabelText('Precio unitario (pesos)'), '5000')
    await userEvent.click(form.getByRole('button', { name: 'Guardar cambios' }))
    expect(api.patch).toHaveBeenLastCalledWith('/productos/p1', { precio: { unitario: 5000, escalas: [] }, precioAnterior: expect.any(Object) })
  })

  it.each([
    ['unitario sin escalas', { unitario: 1500 }, toppers, '1500'],
    ['precio completo', { unitario: 1500, escalas: [] }, toppers, '1500'],
  ])('%s: muestra el valor y cancelar no envia nada', async (_caso, precio, cat, esperado) => {
    const form = await editar(precio, cat)
    expect((form.getByLabelText('Precio unitario (pesos)') as HTMLInputElement).value.replace('.', '')).toBe(esperado)
    await userEvent.click(form.getByRole('button', { name: 'Cancelar' }))
    expect(api.patch).not.toHaveBeenCalled()
  })

  it('escalas sin unitario: las muestra y guardar sin cambios no envia nada', async () => {
    const form = await editar({ escalas: [escala] }, stickers)
    expect(form.getByLabelText('Precio c/u')).toHaveValue('900')
    await userEvent.click(form.getByRole('button', { name: 'Guardar cambios' }))
    expect(api.patch).not.toHaveBeenCalled()
  })

  it('superficies sin precio: exige escalas validas al escribirlas', async () => {
    const form = await editar(null, stickers)
    await userEvent.type(form.getByLabelText('Precio c/u'), '900')
    await userEvent.click(form.getByRole('button', { name: 'Guardar cambios' }))
    expect(api.patch).toHaveBeenLastCalledWith('/productos/p1', { precio: { unitario: null, escalas: [escala] }, precioAnterior: expect.any(Object) })
  })
})

describe('AdminCatalogoPage: edicion diferencial y foco', () => {
  const alfa = {
    _id: 'a',
    nombre: 'Alfa',
    descripcionTecnica: null,
    categoria: toppers,
    especificacionesTecnicas: { material: ' MDF ' },
    imagenes: [],
    precio: { unitario: 1000, escalas: [] },
    activo: true,
  } as unknown as Producto
  const beta = { ...alfa, _id: 'b', nombre: 'Beta' } as unknown as Producto

  beforeEach(() => {
    vi.mocked(api.get).mockImplementation(async (ruta: string) => (ruta === '/categorias' ? [toppers] : [alfa, beta]) as never)
  })

  const editar = (nombre: string) =>
    userEvent.click(within(screen.getByRole('listitem', { name: nombre })).getByRole('button', { name: 'Editar' }))

  async function abrirPagina() {
    render(<AdminCatalogoPage />)
    await screen.findByRole('listitem', { name: 'Alfa' })
  }

  it('cambiar el nombre no envia campos nulos o con espacios que nadie toco', async () => {
    vi.mocked(api.patch).mockResolvedValueOnce({ ...alfa, nombre: 'Alfa 2' })
    await abrirPagina()
    await editar('Alfa')
    await userEvent.type(screen.getByRole('form', { name: 'Editar Alfa' }).querySelector('input[required]')!, ' 2')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(api.patch).toHaveBeenCalledWith('/productos/a', { nombre: 'Alfa 2' })
  })

  it('un guardado que termina tarde no cierra la edicion de otro producto', async () => {
    let terminar: (p: Producto) => void = () => {}
    vi.mocked(api.patch).mockImplementationOnce(() => new Promise<never>((r) => { terminar = r as never }))
    await abrirPagina()
    await editar('Alfa')
    await userEvent.type(within(screen.getByRole('form', { name: 'Editar Alfa' })).getByLabelText('Nombre'), ' 2')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await editar('Beta')
    await act(async () => terminar({ ...alfa, nombre: 'Alfa 2' }))

    expect(screen.getByRole('form', { name: 'Editar Beta' })).toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: 'Alfa 2' })).toBeInTheDocument()
  })

  it('abrir otra edicion no devuelve el foco a la que se cancelo antes', async () => {
    await abrirPagina()
    await editar('Beta')
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    await editar('Beta')
    await editar('Alfa')

    expect(screen.getByRole('form', { name: 'Editar Alfa' })).toContainElement(document.activeElement as HTMLElement)
  })
})
