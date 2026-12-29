import { useState, useEffect, type FormEvent } from 'react'
import { api } from '../../lib/api'
import type { Categoria, Producto, Familia } from '../../types'
import { ETIQUETAS_FAMILIA } from '../../types'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { FormProducto } from '../../components/admin/FormProducto'
import { ProductoAbierto } from '../../components/admin/ProductoAbierto'
import { formatearPrecio } from '../../lib/precio'

const FAMILIAS: Familia[] = ['toppers', 'superficies', 'senaletica', 'papeleria']

// ──────────────────────────────────────────────────────────────
// Categorías
// ──────────────────────────────────────────────────────────────

// formulario controlado en su propio estado, onCreada solo lo empuja a la lista del padre - no hay
// fetch compartido, cada form es autonomo
function FormCategoria({ onCreada }: { onCreada: (c: Categoria) => void }) {
  const [nombre, setNombre] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [familia, setFamilia] = useState<Familia>('toppers')
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setCargando(true)
    try {
      // [!] no se piden dimensionesBase aca, y actualizarCategoria (service) tampoco las acepta -
      // hoy no hay forma desde la UI de cargar medidas sugeridas para una categoria
      const creada = await api.post<Categoria>('/categorias', { nombre, descripcion, familia })
      setNombre('')
      setDescripcion('')
      onCreada(creada)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear categoría')
    } finally {
      setCargando(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 p-4 border border-borde-defecto rounded-tarjeta bg-superficie-elevada">
      <h3 className="font-medium text-texto-principal">Nueva categoría</h3>
      <Input label="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required />
      <Input label="Descripción" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
      <div className="flex flex-col gap-1">
        <label className="text-sm text-texto-secundario">Familia</label>
        <select
          value={familia}
          onChange={(e) => setFamilia(e.target.value as Familia)}
          className="border border-borde-defecto rounded px-3 py-2 text-sm bg-superficie-base text-texto-principal"
          required
        >
          {FAMILIAS.map((f) => (
            <option key={f} value={f}>{ETIQUETAS_FAMILIA[f]}</option>
          ))}
        </select>
      </div>
      {error && <p role="alert" className="text-sm text-error-texto">{error}</p>}
      <Button type="submit" cargando={cargando}>Crear categoría</Button>
    </form>
  )
}

// ──────────────────────────────────────────────────────────────
// Page
// ──────────────────────────────────────────────────────────────

export function AdminCatalogoPage() {
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [productos, setProductos] = useState<Producto[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // error puntual de una fila (activar/desactivar/eliminar), separado del error de carga inicial de arriba
  const [errorFila, setErrorFila] = useState<string | null>(null)
  // un solo producto abierto a la vez. volverA: al cerrar, el foco vuelve a su boton Editar
  const [edicion, setEdicion] = useState<{ abierta: string | null; volverA: string | null }>({ abierta: null, volverA: null })

  // tras crear se ofrece subir las fotos, sin abrir nada solo: quien carga varios productos seguidos no se mueve
  const [recienCreado, setRecienCreado] = useState<Producto | null>(null)

  const abrirEdicion = (id: string) => setEdicion({ abierta: id, volverA: null })

  // solo cierra la edicion que lo pide: un guardado que termina tarde no descarta el borrador de otro producto
  const cerrarEdicion = (id: string) => setEdicion((e) => (e.abierta === id ? { abierta: null, volverA: id } : e))

  useEffect(() => {
    // ambas listas se necesitan de entrada (el form de producto usa las categorias), asi que van en paralelo
    Promise.all([
      api.get<Categoria[]>('/categorias'),
      api.get<Producto[]>('/productos'),
    ])
      .then(([cats, prods]) => {
        setCategorias(cats)
        setProductos(prods)
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setCargando(false))
  }, [])

  const [errorCategoria, setErrorCategoria] = useState<string | null>(null)

  async function toggleCategoria(id: string, activo: boolean) {
    setErrorCategoria(null)
    try {
      await api.patch<Categoria>(`/categorias/${id}`, { activo: !activo })
      setCategorias((prev) => prev.map((c) => (c._id === id ? { ...c, activo: !activo } : c)))
    } catch (err) {
      setErrorCategoria(err instanceof Error ? err.message : 'No pudimos actualizar la categoría')
    }
  }

  async function toggleActivo(id: string, activo: boolean) {
    setErrorFila(null)
    try {
      await api.patch<Producto>(`/productos/${id}`, { activo: !activo })
      setProductos((prev) =>
        prev.map((p) => (p._id === id ? { ...p, activo: !activo } : p)),
      )
    } catch (err) {
      setErrorFila(err instanceof Error ? err.message : 'No pudimos actualizar el producto')
    }
  }

  async function eliminarProducto(id: string) {
    if (!window.confirm('¿Eliminar este producto? No se puede deshacer.')) return
    setErrorFila(null)
    try {
      await api.delete(`/productos/${id}`)
      setProductos((prev) => prev.filter((p) => p._id !== id))
    } catch (err) {
      setErrorFila(err instanceof Error ? err.message : 'No pudimos eliminar el producto')
    }
  }

  if (cargando) return <p className="text-texto-secundario p-8">Cargando catálogo…</p>
  if (error) return <p className="text-error-texto p-8">{error}</p>

  return (
    <div className="max-w-4xl mx-auto p-6 flex flex-col gap-10">
      <h1 className="text-2xl font-semibold text-texto-principal">Gestión del catálogo</h1>

      {/* Categorías */}
      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-medium text-texto-principal">Categorías</h2>
        <FormCategoria onCreada={(c) => setCategorias((prev) => [...prev, c])} />

        <p className="text-sm text-texto-secundario">Al ocultar una categoría, sus productos dejan de verse en el catálogo.</p>
        {errorCategoria && (
          <p role="alert" className="text-sm text-error-texto">
            {errorCategoria}
          </p>
        )}

        <ul className="flex flex-col gap-2 mt-2">
          {categorias.map((c) => (
            <li
              key={c._id}
              aria-label={c.nombre}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border border-borde-defecto rounded-tarjeta bg-superficie-elevada"
            >
              <span className="text-sm text-texto-principal">
                <span className="font-medium">{ETIQUETAS_FAMILIA[c.familia]}</span>
                {' / '}
                {c.nombre}
              </span>
              <div className="flex items-center gap-2">
                <span
                  className={`text-xs px-2 py-0.5 rounded-full ${
                    c.activo ? 'bg-exito-fondo text-exito-texto' : 'bg-borde-defecto text-texto-secundario'
                  }`}
                >
                  {c.activo ? 'Activa' : 'Oculta'}
                </span>
                <Button type="button" variante="secundario" tamano="sm" onClick={() => toggleCategoria(c._id, c.activo)}>
                  {c.activo ? 'Ocultar' : 'Mostrar'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Productos */}
      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-medium text-texto-principal">Productos</h2>
        <FormProducto
          categorias={categorias}
          onGuardado={(p) => {
            setProductos((prev) => [...prev, p])
            setRecienCreado(p)
          }}
        />
        {recienCreado && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-texto-principal">
            <p role="status">Creaste «{recienCreado.nombre}».</p>
            <Button
              type="button"
              variante="secundario"
              tamano="sm"
              onClick={() => {
                abrirEdicion(recienCreado._id)
                setRecienCreado(null)
              }}
            >
              Agregar sus fotos
            </Button>
          </div>
        )}

        {errorFila && (
          <p role="alert" className="text-sm text-error-texto">
            {errorFila}
          </p>
        )}

        <ul className="flex flex-col gap-2 mt-2">
          {productos.map((p) =>
            edicion.abierta === p._id ? (
              <li key={p._id}>
                <ProductoAbierto
                  producto={p}
                  onColor={(colorLamina, foto) =>
                    // si mientras respondia cambio la principal, ese color ya no es de la foto que se ve
                    setProductos((prev) =>
                      prev.map((x) => (x._id === p._id && x.imagenes[0] === foto ? { ...x, colorLamina } : x)),
                    )
                  }
                  onRecargarFotos={async () => {
                    const { imagenes, colorLamina } = await api.get<Producto>(`/productos/${p._id}`)
                    setProductos((prev) => prev.map((x) => (x._id === p._id ? { ...x, imagenes, colorLamina } : x)))
                  }}
                  onCerrar={() => cerrarEdicion(p._id)}
                >
                  <FormProducto
                    categorias={categorias}
                    producto={p}
                    onGuardado={(guardado) => {
                      setProductos((prev) => prev.map((x) => (x._id === guardado._id ? guardado : x)))
                      cerrarEdicion(p._id)
                    }}
                    onCancelar={() => cerrarEdicion(p._id)}
                    onConflicto={() =>
                      // solo se refresca ese producto, y solo si nada lo cambio mientras llegaba la respuesta
                      void api
                        .get<Producto[]>('/productos')
                        .then((frescos) =>
                          setProductos((prev) => prev.map((x) => (x === p ? (frescos.find((f) => f._id === x._id) ?? x) : x))),
                        )
                        .catch(() => undefined)
                    }
                    onFotos={(imagenes) =>
                      // el color elegido era de la foto principal: si cambia, el servidor lo devuelve al automatico
                      setProductos((prev) =>
                        prev.map((x) =>
                          x._id === p._id
                            ? { ...x, imagenes, colorLamina: imagenes[0] === x.imagenes[0] ? x.colorLamina : null }
                            : x,
                        ),
                      )
                    }
                  />
                </ProductoAbierto>
              </li>
            ) : (
            <li
              key={p._id}
              aria-label={p.nombre}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border border-borde-defecto rounded-tarjeta bg-superficie-elevada"
            >
              <div className="flex min-w-0 basis-full items-center gap-3 sm:basis-0 sm:grow">
                {p.imagenes[0] && <img src={p.imagenes[0]} alt="" loading="lazy" className="h-11 w-11 rounded-md object-cover" />}
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium text-texto-principal">{p.nombre}</span>
                  <span className="text-xs text-texto-secundario">
                    {typeof p.categoria === 'object'
                      ? `${ETIQUETAS_FAMILIA[p.categoria.familia]} / ${p.categoria.nombre}`
                      : '—'}
                    {` · ${formatearPrecio(p.precio)}`}
                    {!p.imagenes[0] && ' · sin fotos'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variante="secundario"
                  tamano="sm"
                  autoFocus={edicion.volverA === p._id}
                  onClick={() => abrirEdicion(p._id)}
                >
                  Editar
                </Button>
                <button
                  onClick={() => toggleActivo(p._id, p.activo)}
                  className={`text-xs px-3 py-1 rounded-full border transition-colors ${
                    p.activo
                      ? 'border-borde-defecto text-texto-secundario hover:border-error-borde hover:text-error-texto'
                      : 'border-exito-borde text-exito-texto hover:bg-exito-fondo'
                  }`}
                >
                  {p.activo ? 'Desactivar' : 'Activar'}
                </button>
                <button
                  onClick={() => eliminarProducto(p._id)}
                  className="text-xs px-3 py-1 rounded-full border border-borde-defecto text-texto-secundario hover:border-error-borde hover:text-error-texto transition-colors"
                >
                  Eliminar
                </button>
              </div>
            </li>
            ),
          )}
        </ul>
      </section>
    </div>
  )
}
