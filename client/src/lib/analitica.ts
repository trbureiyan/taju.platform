// lo que se manda a Vercel Analytics y Speed Insights: la pagina visitada, sin el identificador de ningun pedido.
// los productos del catalogo se dejan, que son justo lo que interesa medir
const PEDIDO_EN_LA_RUTA = /(\/mis-pedidos\/)[a-f\d]{24}/gi
const ID_EN_LA_CONSULTA = /([?&][^=&#]*=)[a-f\d]{24}/gi

/** `beforeSend` de las dos herramientas: devuelve el mismo evento con la direccion recortada. */
export function sinIdentificadores<T extends { url: string }>(evento: T): T {
  return { ...evento, url: evento.url.replace(PEDIDO_EN_LA_RUTA, '$1:id').replace(ID_EN_LA_CONSULTA, '$1:id') }
}
