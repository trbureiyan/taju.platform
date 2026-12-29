import { useEffect, useState } from 'react'

const CADA_MS = 60_000

/** La hora actual, puesta al día cada minuto y al volver a una pestaña oculta. No pide nada al servidor. */
export function useAhora(): Date {
  const [ahora, setAhora] = useState(() => new Date())

  useEffect(() => {
    const actualizar = () => setAhora(new Date())
    const alVolver = () => {
      if (document.visibilityState === 'visible') actualizar()
    }
    const reloj = window.setInterval(actualizar, CADA_MS)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      window.clearInterval(reloj)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [])

  return ahora
}
