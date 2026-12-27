import type { Familia } from '../../types'
import { leerPesos, type EscalaEscrita } from '../../lib/precioAdmin'
import { formatearPesos } from '../../lib/precio'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'

// muestra como se entendio lo escrito, para que "45.000" no se confunda con 45
function lectura(texto: string): string | undefined {
  const valor = leerPesos(texto)
  // solo cuando lo escrito no es ya como se va a mostrar: repetirlo es ruido
  return valor === null || texto.trim() === valor.toLocaleString('es-CO') ? undefined : `Se mostrará como ${formatearPesos(valor)}`
}

interface CamposPrecioProps {
  familia: Familia
  unitario: string
  onUnitario: (valor: string) => void
  escalas: EscalaEscrita[]
  onEscalas: (escalas: EscalaEscrita[]) => void
  /** Pone el foco en el primer precio. */
  enfocar?: boolean
}

/**
 * Precio del producto en el panel: uno por unidad, o por escalas de cantidad en superficies.
 */
export function CamposPrecio({ familia, unitario, onUnitario, escalas, onEscalas, enfocar = false }: CamposPrecioProps) {
  if (familia !== 'superficies') {
    return (
      <Input
        label="Precio unitario (pesos)"
        inputMode="numeric"
        value={unitario}
        autoFocus={enfocar}
        onChange={(e) => onUnitario(e.target.value)}
        hint={lectura(unitario)}
      />
    )
  }

  const cambiar = (i: number, campo: keyof EscalaEscrita, valor: string) =>
    onEscalas(escalas.map((escala, n) => (n === i ? { ...escala, [campo]: valor } : escala)))

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm text-texto-secundario">Precio por cantidad</legend>
      {escalas.map((escala, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_2.75rem] items-start gap-2">
          <Input label="Desde" inputMode="numeric" value={escala.desde} onChange={(e) => cambiar(i, 'desde', e.target.value)} />
          <Input
            label="Precio c/u"
            inputMode="numeric"
            value={escala.precio}
            autoFocus={enfocar && i === 0}
            onChange={(e) => cambiar(i, 'precio', e.target.value)}
            hint={lectura(escala.precio)}
          />
          {escalas.length > 1 && (
            <Button
              type="button"
              variante="fantasma"
              tamano="sm"
              className="mt-6"
              aria-label="Quitar escala"
              onClick={() => onEscalas(escalas.filter((_, n) => n !== i))}
            >
              ×
            </Button>
          )}
        </div>
      ))}
      <Button type="button" variante="secundario" tamano="sm" className="self-start" onClick={() => onEscalas([...escalas, { desde: '', precio: '' }])}>
        Agregar escala
      </Button>
    </fieldset>
  )
}
