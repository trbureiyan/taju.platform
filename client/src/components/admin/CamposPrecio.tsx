import type { Familia } from '../../types'
import { leerPesos, type EscalaEscrita } from '../../lib/precioAdmin'
import { formatearPesos } from '../../lib/precio'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'

// muestra como se entendio lo escrito, para que "45.000" no se confunda con 45
function lectura(texto: string): string | undefined {
  const valor = leerPesos(texto)
  return valor === null ? undefined : `Se mostrará como ${formatearPesos(valor)}`
}

interface CamposPrecioProps {
  familia: Familia
  unitario: string
  onUnitario: (valor: string) => void
  escalas: EscalaEscrita[]
  onEscalas: (escalas: EscalaEscrita[]) => void
}

/**
 * Precio del producto en el panel: uno por unidad, o por escalas de cantidad en superficies.
 */
export function CamposPrecio({ familia, unitario, onUnitario, escalas, onEscalas }: CamposPrecioProps) {
  if (familia !== 'superficies') {
    return (
      <Input
        label="Precio unitario (pesos)"
        inputMode="numeric"
        value={unitario}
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
        <div key={i} className="flex flex-wrap items-start gap-2">
          <Input label="Desde (unidades)" inputMode="numeric" value={escala.desde} onChange={(e) => cambiar(i, 'desde', e.target.value)} />
          <Input
            label="Precio por unidad (pesos)"
            inputMode="numeric"
            value={escala.precio}
            onChange={(e) => cambiar(i, 'precio', e.target.value)}
            hint={lectura(escala.precio)}
          />
          {escalas.length > 1 && (
            <Button type="button" variante="fantasma" tamano="sm" className="self-end" onClick={() => onEscalas(escalas.filter((_, n) => n !== i))}>
              Quitar escala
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
