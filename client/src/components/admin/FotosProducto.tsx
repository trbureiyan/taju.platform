import { useRef, useState, type ChangeEvent } from 'react'
import { api } from '../../lib/api'
import { comprimirImagen, TIPOS_IMAGEN_ACEPTADOS } from '../../lib/comprimirImagen'
import type { Producto } from '../../types'
import { Button } from '../ui/Button'

// espejo de MAX_FOTOS_PRODUCTO en server/src/modules/catalog/catalog.service.ts
export const MAX_FOTOS = 6

/**
 * Fotos de un producto en el panel: subir, quitar y elegir la principal. Cada cambio se guarda al momento,
 * aparte del botón "Guardar cambios" del formulario que la contiene.
 * @prop producto - Producto ya creado.
 * @prop onFotos - Recibe la lista de fotos tal como quedó guardada.
 */
export function FotosProducto({ producto, onFotos }: { producto: Producto; onFotos: (imagenes: string[]) => void }) {
  const selector = useRef<HTMLInputElement>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fotos = producto.imagenes
  const libres = MAX_FOTOS - fotos.length

  async function subir(e: ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(e.target.files ?? [])
    e.target.value = '' // permite volver a elegir el mismo archivo tras un fallo
    if (archivos.length === 0) return
    setError(null)
    const fallos: string[] = []
    if (archivos.length > libres) fallos.push(`Solo caben ${libres} fotos más; las demás no se subieron.`)

    const porSubir = archivos.slice(0, libres)
    for (const [i, archivo] of porSubir.entries()) {
      setOcupado(`Subiendo foto ${i + 1} de ${porSubir.length}…`)
      try {
        const cuerpo = new FormData()
        cuerpo.append('imagenes', await comprimirImagen(archivo))
        const guardado = await api.postForm<Producto>(`/productos/${producto._id}/fotos`, cuerpo)
        onFotos(guardado.imagenes)
      } catch (err) {
        fallos.push(`${archivo.name}: ${err instanceof Error ? err.message : 'no se pudo subir'}`)
      }
    }
    setOcupado(null)
    if (fallos.length) setError(fallos.join(' '))
  }

  async function guardar(imagenes: string[]) {
    setError(null)
    setOcupado('Guardando…')
    try {
      const guardado = await api.patch<Producto>(`/productos/${producto._id}`, { imagenes })
      onFotos(guardado.imagenes)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos guardar las fotos')
    } finally {
      setOcupado(null)
    }
  }

  function quitar(url: string) {
    if (!window.confirm('¿Quitar esta foto del producto?')) return
    void guardar(fotos.filter((f) => f !== url))
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm text-texto-secundario">
        Fotos ({fotos.length} de {MAX_FOTOS}). La primera es la del catálogo y los cambios se guardan al momento.
      </legend>
      {fotos.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {fotos.map((url, i) => (
            <li key={url} className="flex w-32 flex-col items-center gap-1">
              <img
                src={url}
                alt={`Foto ${i + 1} de ${producto.nombre}`}
                className="h-32 w-32 rounded-md border border-borde-defecto object-cover"
              />
              {i === 0 ? (
                <span className="flex min-h-boton items-center text-xs font-medium text-texto-principal">Principal</span>
              ) : (
                <Button
                  type="button"
                  variante="secundario"
                  tamano="sm"
                  disabled={Boolean(ocupado)}
                  aria-label={`Usar la foto ${i + 1} como principal`}
                  onClick={() => guardar([url, ...fotos.filter((f) => f !== url)])}
                >
                  Hacer principal
                </Button>
              )}
              <Button
                type="button"
                variante="fantasma"
                tamano="sm"
                disabled={Boolean(ocupado)}
                aria-label={`Quitar la foto ${i + 1}`}
                onClick={() => quitar(url)}
              >
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={selector}
        type="file"
        multiple
        accept={TIPOS_IMAGEN_ACEPTADOS.join(',')}
        onChange={subir}
        data-testid="selector-fotos"
        className="hidden"
      />
      <Button
        type="button"
        variante="secundario"
        tamano="sm"
        className="self-start"
        disabled={Boolean(ocupado) || libres <= 0}
        onClick={() => selector.current?.click()}
      >
        Subir fotos
      </Button>
      <p role="status" className="text-sm text-texto-secundario">{ocupado}</p>
      {error && <p role="alert" className="text-sm text-error-texto">{error}</p>}
    </fieldset>
  )
}
