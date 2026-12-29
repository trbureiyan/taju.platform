import { useEffect, useState } from 'react'
import { medirTitulo } from '../../lib/canvasLamina'
import { ANCHO_LAMINA, precioLamina, tamanoTitulo, textoSobre } from '../../lib/lamina'
import type { Precio } from '../../types'

// las medidas se dan sobre una lamina de 600 px de ancho y escalan con ella (cqw)
const u = (px: number) => `${(px * 100) / ANCHO_LAMINA}cqw`

interface LaminaProps {
  nombre: string
  precio?: Partial<Precio> | null
  /** Foto principal. Sin ella, el hueco lo ocupa el isotipo. */
  foto?: string
  /** Color del marco, #RRGGBB. */
  color: string
}

/** Lámina de presentación de un producto: la foto y un marco de color con el título y el precio grandes. */
export function Lamina({ nombre, precio, foto, color }: LaminaProps) {
  // hasta que Poppins cargue, el titulo se mide con otra letra: se vuelve a medir al llegar
  const [, setLetraLista] = useState(false)
  useEffect(() => {
    void document.fonts?.load('600 40px Poppins').then(() => setLetraLista(true))
  }, [])

  const { antes, cifra, conCifra } = precioLamina(precio)
  const tamCifra = !conCifra ? 48 : cifra.length > 8 ? 56 : 68

  return (
    <div className="@container w-full max-w-md">
      <figure
        aria-label={`Lámina de ${nombre}`}
        className="flex aspect-[4/5] flex-col overflow-hidden rounded-tarjeta"
        style={{ backgroundColor: color, color: textoSobre(color).css }}
      >
        <div className="relative min-h-0 flex-1">
          {foto ? (
            <img src={foto} alt={nombre} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center bg-contexto-suave">
              <img src="/brand/taju-isotipo.svg" alt="" style={{ width: u(220) }} />
            </div>
          )}
        </div>
        <figcaption className="flex flex-col" style={{ padding: `${u(22)} ${u(28)} ${u(24)}`, gap: u(14) }}>
          <span
            className="font-semibold tracking-tight [overflow-wrap:anywhere]"
            style={{ fontSize: u(tamanoTitulo(nombre, medirTitulo)), lineHeight: 1.08 }}
          >
            {nombre}
          </span>
          <span className="flex items-end justify-between" style={{ gap: u(16) }}>
            <span className="flex min-w-0 flex-col">
              <span style={{ fontSize: u(16), lineHeight: 1.3 }}>{antes}</span>
              <span className="whitespace-nowrap font-semibold tabular-nums" style={{ fontSize: u(tamCifra), lineHeight: 1 }}>
                {cifra}
              </span>
            </span>
            <img src="/brand/taju-isotipo.svg" alt="TaJú" className="flex-none" style={{ width: u(66) }} />
          </span>
        </figcaption>
      </figure>
    </div>
  )
}
