# AGENTS

> [!IMPORTANT]
> **Directiva de Interacción:** El agente debe responder siempre al inicio de cada interacción dirigiéndose directamente al usuario como **TaJú** (ej. "Hola TaJú," o "TaJú:"), tratando al usuario como la persona/entidad principal del taller.

taju.platform | Plataforma web MERN para TaJú, taller de corte y grabado láser en Neiva (Huila) que produce papelería y objetos personalizados para celebraciones y eventos.
React 19 + TypeScript + Tailwind (client), Node.js 24 LTS + Express.js + TypeScript (server), MongoDB Atlas + Mongoose, Cloudinary, JWT en memoria.

---

## Repository Map

```text
taju.platform/
├── client/                          # React 19 + TypeScript + Vite + Tailwind
│   ├── index.html                   # entry point — Google Fonts aqui, no en CSS
│   ├── tailwind.config.js           # consume CSS vars, no duplica valores
│   ├── vite.config.ts
│   ├── tsconfig.json
│   └── src/
│       ├── main.tsx                 # render root
│       ├── App.tsx                  # router root
│       ├── styles/
│       │   ├── tokens.css           # fuente unica de tokens — ver 04-tokens-de-diseno.md
│       │   └── index.css            # @import tokens + tailwindcss + @config (obligatorio) + reset base
│       ├── components/
│       │   ├── ui/                  # primitivos compartidos: Button, Input, Select, Badge, Dialog (modal), Snackbar (aviso), Casilla...
│       │   ├── acceso/              # registro e ingreso: constancia, contenedor, formulario de ingreso, botón de contraseña, titulares
│       │   ├── catalog/             # catalogo: tarjeta, estantes, barra de filtros, navegacion de familias
│       │   ├── producto/            # detalle de producto: galeria, precio por escala, antes de pedir, especificaciones
│       │   ├── orders/              # seguimiento de pedidos: tarjeta, linea de avance, linea de tiempo, entrega, acciones
│       │   ├── pedido/              # solicitud de pedido: momentos, zona de referencias, tira de días, hoja de resumen
│       │   ├── admin/               # panel de taller — tono neutro, sin acento rosa (AcuerdoDialog: fecha, entrega y anticipo; avisa sin bloquear una fecha en dia sin servicio)
│       │   ├── vitrina/             # bloques de la landing en / + contenido.ts (texto por familia, fuente unica)
│       │   └── shared/              # layout, nav, footer, EsperaTaller, feedback generico
│       ├── hooks/                   # un archivo por concern (useDespertarServidor.ts, useMedia.ts, etc.)
│       ├── lib/                     # utilidades del cliente (api.ts, catalogo.ts, precio.ts, movimiento.ts, politicas.ts, horario.ts, retorno.ts, validarAcceso.ts, politicaDatos.ts, etc.)
│       └── types/                   # tipos compartidos (pedido.types.ts, etc.)
├── server/                          # Node.js 24 LTS + Express + TypeScript
│   ├── tsconfig.json                # CommonJS, typecheck incluye los *.test.ts
│   ├── tsconfig.build.json          # build a dist/, excluye tests y src/test/
│   ├── vitest.config.mts            # entorno node, JWT_SECRET fijo de prueba
│   └── src/
│       ├── index.ts                 # arranque: conecta Mongo y escucha
│       ├── app.ts                   # crearApp(): middleware + rutas, sin puerto (lo usan los tests)
│       ├── test/                    # helpers de test: mongod en memoria (replica set), fixtures
│       ├── routes/                  # router raiz, monta cada modulo bajo /api
│       ├── modules/                 # slice vertical por dominio: auth/, catalog/, pedidos/
│       │   └── <dominio>/           # *.routes.ts + *.controller.ts + *.service.ts juntos
│       ├── models/                  # esquemas Mongoose
│       ├── middleware/              # auth, RBAC, validacion, upload
│       └── lib/                     # db.ts, cloudinary.ts, jwt.ts, errors.ts
├── public/
│   └── brand/                       # SVGs de marca — nunca editar
├── tools/
│   ├── db-local/                    # modulo externo: prepara MongoDB local (pnpm db:local)
│   └── seed-dev/                    # modulo externo: puebla taju-dev con datos de muestra (pnpm seed:dev)
├── .docs/                           # documentacion normativa
│   └── branding/                    # fuentes de verdad de marca
├── .github/
│   └── workflows/
│       └── ci.yml                   # lint | typecheck | build | test en main y dev
└── AGENTS.md
```

**Layer architecture:** Request → `routes/index.ts` (monta cada modulo) → `modules/<dominio>/*.routes.ts` → `*.controller.ts` (request/response) → `*.service.ts` (logica de negocio) → `models/` (Mongoose) → MongoDB Atlas.

---

## Commands

| Command | Purpose | Notes |
|---|---|---|
| `pnpm dev:client` | Vite dev server (client) | Puerto 5173 por defecto |
| `pnpm dev:server` | tsx watch (server) | Puerto 3001 por defecto |
| `pnpm build:client` | tsc + vite build | Correr antes de todo push |
| `pnpm typecheck` | tsc --noEmit en client y server | Corre en el hook pre-push |
| `pnpm lint` | eslint en client y server | Corre en el hook pre-push |
| `pnpm --filter taju-client build` | build directo del client | |
| `pnpm --filter taju-server build` | tsc compila a server/dist/ | Usa `tsconfig.build.json` |
| `pnpm --filter taju-client test` | Vitest + jsdom | `test:watch` para modo interactivo |
| `pnpm --filter taju-server test` | Vitest + mongod en memoria | Incluye la prueba de carga de pedidos (autocannon) |
| `pnpm db:local` | Crea colecciones e indices en MongoDB local | Idempotente, rechaza destinos no locales, exige replica set. Ver `tools/db-local/README.md` |
| `pnpm seed:dev` | Puebla `taju-dev` con categorias/productos/usuarios de muestra | Idempotente via `$setOnInsert`. `--permitir-prod` habilita sembrar SOLO catalogo en `taju-prod` (nunca usuarios — la password de muestra es publica), con confirmacion tipeada que `--yes` no puede saltarse. Ver `tools/seed-dev/README.md`. Mutacion de datos — confirmar con el usuario antes de correr (Dangerous Commands) |

Workspaces: `pnpm --filter taju-client <script>` o `--filter taju-server` para correr un solo lado.

**Git hooks:** `husky` gestiona `.husky/pre-push`, que corre `pnpm typecheck && pnpm lint` antes de cada `git push`. Se instala solo via el script `prepare` al correr `pnpm install` — no requiere setup manual. Los tests no están en el hook a propósito: `mongodb-memory-server` agrega latencia de arranque en cada corrida y ya los cubre el CI; el hook solo atrapa el error mas comun (uno que CI hubiera atrapado igual) sin frenar cada push.

### Dangerous Commands

> [!CAUTION]
> The following commands modify the database schema or data. **Never run autonomously without explicit user confirmation.** State what you intend to do and wait for approval. Some operations are irreversible.

***

## Task Intake and Research

When assigned a task:

1. Leer `AGENTS.md` primero. Si el trabajo toca infraestructura, despliegue, Atlas, Render, Cloudinary, o cualquier credencial/cuenta de servicio, leer también `.docs/WALKTHROUGH.md` — gitignoreado a propósito, contiene contexto sensible (estado real de accesos, decisiones interinas de seguridad, credenciales de referencia) que nunca se documenta en este archivo ni en ningún archivo versionado del repo público.
2. Leer el prompt con atención. Identificar el objetivo, las restricciones y el alcance antes de tocar archivos.
3. Inspeccionar los archivos relevantes con lecturas exactas y dirigidas. No hacer escaneos amplios de directorios cuando se conocen rutas específicas.
4. Verificar la implementación actual antes de escribir código. Nunca asumir la estructura: inspeccionarla.
5. Identificar edge cases del stack (ver sección Current Risk Areas) antes de redactar un plan.

### Rules of Engagement

- Empezar con el conjunto mínimo de archivos plausible. Búsqueda dirigida sobre escaneos amplios.
- Ignorar `client/dist/`, `server/dist/`, `node_modules/`.
- Si un task toca `server/src/modules/auth/`, revisar también `server/src/middleware/rbac.ts` y las rutas protegidas — forman una unidad.
- Si un task toca `client/src/styles/tokens.css`, revisar también `client/tailwind.config.js` y `.docs/branding/04-tokens-de-diseno.md` — los tres deben coincidir.
- Si un task toca `server/src/models/`, revisar también el servicio y el controlador correspondiente — no modificar el schema sin revisar las consultas que lo consumen.

**Audit before acting:** Verificar cada hallazgo contra el código actual. Corregir solo los problemas aún válidos. Saltear el resto con una razón breve. Mantener los cambios mínimos. Validar después.

### Documentation Maintenance

- `docs/superpowers/` — planes, specs y artefactos de sesiones de agente — está en `.gitignore` y no se commitea. Es trabajo efímero de sesión. No agregar sus archivos con `git add -f` ni moverlos fuera del directorio para versionarlos.
- `AGENTS.md` es documentación versionada del proyecto, no una nota local desechable.
- Todo cambio grande en arquitectura, auth, seguridad, base de datos, despliegue, dependencias, rutas o flujo de trabajo debe revisar este archivo y los docs relacionados.
- Si el cambio modifica una instrucción, un riesgo, un comando o una descripción de arquitectura, actualizar la documentación en el mismo commit.
- Si tras la revisión no se necesita ninguna edición, registrar esa decisión en el resumen del cambio. No dejar instrucciones contradictorias.

Los documentos de marca en `.docs/branding/` son normativos y versionados. Un agente no los edita por iniciativa propia. Si una decisión de implementación contradice lo escrito ahí, la decisión está mal, no el documento. Si el documento está genuinamente equivocado, señalarlo y esperar confirmación antes de tocarlo.

---

## Current Risk Areas

Document known landmines here. Be specific: name the files, describe the behavior, state the failure mode.

- **Auth / JWT flow**: Token almacenado en memoria del cliente — sin `localStorage`, sin cookies. Al recargar la página el token se pierde; es intencional. Cualquier cambio en la estructura del payload afecta todas las rutas autenticadas. Modulo de auth: `server/src/modules/auth/`.
- **Autorización de datos al registrarse**: `POST /auth/registrar` exige `aceptaDatos: true`; el servidor sella `autorizacionDatos { version, aceptadaEn }` en `Usuario` con `VERSION_POLITICA_DATOS` (`auth.service.ts`) y su propia fecha, nunca con lo que mande el cliente. Es la prueba que el art. 9 de la Ley 1581 pide poder mostrar. Las cuentas anteriores no lo tienen (sin migración). La versión se espeja en `client/src/lib/politicaDatos.ts`: si el texto de `/datos` cambia de fondo, sube en los dos lados. Desplegar el servidor antes que el cliente: un cliente que no envía `aceptaDatos` recibe 400.
- **RBAC**: Dos roles — `cliente` y `administrador`. El middleware de Express valida el rol en rutas de taller. Middleware: `server/src/middleware/rbac.ts`; las rutas de taller usan `soloAdmin`, que además confirma en la base que la cuenta siga siendo de administrador. Las lecturas públicas del catálogo hacen lo mismo en `attachUsuarioOpcional` (`middleware/auth.ts`): un token de administrador que ya no lo es se lee como anónimo.
- **Cloudinary**: Las llamadas son reales solo en producción. En tests interceptar el módulo de integración completo; nunca hacer llamadas reales. Módulo: `server/src/lib/cloudinary.ts`.
- **MongoDB Atlas**: `MONGO_URI` define el entorno de destino. Un seed o reset en producción es irreversible. Estado real del Network Access, service accounts y cualquier detalle de acceso: `.docs/WALKTHROUGH.md`, nunca acá.
- **Tokens de diseño**: El archivo de tokens CSS y `.docs/branding/04-tokens-de-diseno.md` deben coincidir. Una discrepancia es un error, no una ambigüedad.
- **Estados de pedido**: El enum `EstadoPedido` en TypeScript, el campo en Mongoose y las etiquetas en la UI deben ser el mismo string. Cualquier divergencia genera inconsistencias silenciosas. La máquina de estados es la tabla `TRANSICIONES` de `server/src/modules/pedidos/pedidos.service.ts`, no el orden del enum: `cancelado` no es el siguiente de ningún estado. Las compuertas de `confirmado` y `en_produccion` viven en `faltantesParaAvanzar` (`pedidos.service.ts`) y se espejan en el cliente en `client/src/lib/pedidoAdmin.ts` con los mismos textos (ahí solo guían: la tarjeta del tablero cambia "avanzar" por la acción que completa lo que falta; quien lo hace cumplir es el server; `CANCELABLES` espeja `TRANSICIONES`). Cambiar una compuerta o su texto exige cambiar los dos lados: si divergen, el panel ofrece avanzar y el server lo rechaza con 409, o pide completar algo que no hace falta. `registrarAcuerdo` aplica la misma compuerta de `confirmado` a un pedido ya confirmado o más avanzado: un acuerdo posterior no puede dejarlo sin fecha ni dirección.
- **Número de pedido**: `Pedido.numero` es un consecutivo que asigna el `pre('save')` del modelo desde la colección `contadors` (`models/Contador.ts`), así cubre web y taller. Lo que se inserte sin `save` (`insertMany`, `collection.insertOne`) queda sin número. Puede haber huecos. Es adivinable: nunca usarlo como permiso ni en una ruta pública; las URLs siguen con `_id`. `codigoPedido` (`client/src/lib/pedido.ts`) muestra `TJ-0482`, y en los pedidos anteriores el código derivado del `_id`.
- **Idempotencia en creación de pedidos**: `crearPedido` (`server/src/modules/pedidos/pedidos.service.ts`) reserva una clave (hash del payload completo, incluido el contenido de cada archivo, + clienteId) en la colección `idempotencia_pedidos` dentro de una transacción junto al `Pedido.create`. Un envío idéntico dentro de 60 s recibe 409. Requiere replica set: Atlas M0 sirve, un mongod standalone local no. Si se agrega un campo al payload de creación, sumarlo a `claveIdempotencia()` o dos pedidos distintos colisionan. Cancelar un pedido (el cliente o el taller) borra su reserva en la misma transacción que guarda el estado (`guardarCancelacion`), así se puede volver a enviar de inmediato. El perdedor de una carrera simultánea ya subió sus imágenes a Cloudinary antes de perder — el catch de la clave duplicada las borra con `eliminarImagen` (best-effort, no bloquea la respuesta 409 si Cloudinary falla). Además, una cuenta sin ningún pedido confirmado tiene como mucho 10 sin confirmar (`PEDIDOS_PENDIENTES_MAXIMOS`, `pedidos.requisitos.ts`): el siguiente recibe 409. Una cuenta con algún pedido que haya llegado a `confirmado` o más (estado actual o `historialEstados.estadoNuevo`) queda exenta para siempre, aunque después se cancele; un pedido cancelado antes de confirmarse no da la exención y sigue ocupando cupo 24 h desde que se creó (`HORAS_QUE_CUENTA_UN_CANCELADO`), para que crear y cancelar en bucle no salte el tope. El máximo se garantiza también con envíos simultáneos: la transacción de creación escribe primero en el `Usuario` (`turnoPedidos`), así dos envíos de una cuenta chocan, el perdedor se reintenta y cuenta de nuevo. El conteo previo a las subidas es solo para no gastarlas; quien pierde la carrera sí sube sus fotos y se borran. El costo es que las creaciones de una misma cuenta se serializan, incluidas las de clientes sin tope.
- **Fotos del catálogo**: `POST /productos/:id/fotos` sube una foto a `taju/catalogo` (las referencias de pedidos van en `taju/pedidos`) y la agrega a `imagenes`; máximo `MAX_FOTOS_PRODUCTO`. Quitar o elegir la principal es `PATCH /productos/:id/fotos`, una foto por operación; `PATCH /productos/:id` no acepta `imagenes` (reemplazar la lista completa perdía las subidas de otra persona). Quitar una foto o eliminar el producto no la borra de Cloudinary.
- **Lámina de presentación**: `colorLamina` (`#RRGGBB` o `null`) guarda solo el color elegido a mano; `null` es el automático, que calcula el navegador desde la foto principal (`client/src/lib/lamina.ts`, sin contar blancos, grises ni negros). El servidor lo devuelve a `null` cuando cambia la foto principal y la web lo espeja (`AdminCatalogoPage`). `PATCH /productos/:id` con `colorLamina` exige `fotoPrincipal` (la URL sobre la que se eligió, o `null` sin fotos; si falta, 400): la condición va en el filtro de la escritura y, si la principal ya es otra, responde 409 sin guardar nada. El panel entonces trae las fotos actuales, descarta el color probado y no lo reintenta. La foto se lee con `crossOrigin="anonymous"`: un proveedor de imágenes sin CORS deja la lámina en morado. Desplegar el servidor antes que el cliente: uno anterior rechaza `colorLamina` con 400.
- **Escala de precios**: La familia `superficies` opera con precio por cantidad (mínimo 12 unidades). Lógica diferente al precio por unidad del resto. Cualquier componente de precio debe soportar ambos modelos.
- **TypeScript 7 bloqueado por typescript-eslint**: `typescript-eslint@8.x` soporta TS `>=4.8.4 <6.1.0`. Fijado en `6.0.3` hasta que typescript-eslint soporte TS 7 (tracking: [#10940](https://github.com/typescript-eslint/typescript-eslint/issues/10940)). No subir `typescript` a `7.x` en ninguno de los dos `package.json` hasta que ese issue esté cerrado.
- **Tailwind v4 requiere `@tailwindcss/vite`**: El paquete `tailwindcss@4` no incluye plugin PostCSS. La integración es via `@tailwindcss/vite` registrado en `client/vite.config.ts`. `postcss.config.js` tiene solo `autoprefixer`. El CSS usa `@import "tailwindcss"` seguido de `@config "../../tailwind.config.js"` en `client/src/styles/index.css`. Tailwind v4 **no** detecta el archivo JS por su cuenta: sin `@config` ninguna clase del sistema (`bg-accion`, `rounded-tarjeta`, `text-h1`...) se compila y el sitio se ve sin estilos de marca, sin error de build. Verificar con `grep -c '\.bg-accion' client/dist/assets/*.css` tras `pnpm build:client`.
- **Zod v4 — `z.record()` requiere dos args**: En Zod v3 `z.record(z.string())` infería `Record<string, string>`. En v4 el único argumento es el key schema y los valores quedan como `unknown`. Forma correcta: `z.record(z.string(), z.string())`. Buscar `z\.record\([^,)]+\)` si se agrega código nuevo con Zod.
- **Zod v4 — `error.flatten()` removido**: `ZodError.prototype.flatten()` no existe en v4. Reemplazar con `z.flattenError(error)`. Cualquier código nuevo que acceda a errores Zod debe usar la función standalone.
- **Render dormido / despertador**: `useDespertarServidor` (montado en `Layout`) pega a `origen + '/health'` una vez por carga. `/health` cuelga de la raíz del servidor, no de `/api`: concatenar a `VITE_API_URL` da 404. Es la red de seguridad de `keep-alive.yml` (que GitHub desactiva tras 60 días sin push); no borrar uno asumiendo que el otro alcanza.
- **Reduced-motion con `motion`**: usar `useMedia('(prefers-reduced-motion: reduce)')`, no `useReducedMotion()` de motion, que cachea la preferencia a nivel de módulo (no reacciona a cambios y rompe los tests que simulan la media query). `MotionConfig reducedMotion="user"` en `App.tsx` cubre las transformaciones.
- **Logo en el encabezado**: `Nav.tsx` usa `taju-compacto.svg`, recortado al trazo, con `object-contain` y ancho/alto fijos. No editar el archivo a mano; se re-exporta desde el PDF oficial.
- **Catálogo en el cliente**: `useCatalogo()` trae todo `/productos` una vez y guarda el último resultado en memoria (volver del detalle pinta al instante). Esa cache va atada al token: con sesión de administrador la respuesta incluye productos inactivos, así que un cambio de sesión la descarta y vuelve a pedir; cualquier cache nueva de datos del servidor debe seguir la misma regla, y no se pasan datos del servidor por `location.state` (el historial sobrevive al logout; el detalle pinta al instante con `productoEnCatalogo`); familia, búsqueda, orden y ocasión se filtran en el cliente y viven en la URL (`useFiltrosCatalogo`). Diseñado para 30 a 100 productos: si el catálogo pasa de ~100, mover búsqueda y paginación al servidor. `lib/api.ts` lanza `ErrorApi` con el código HTTP; una caída de red llega como `TypeError`, no como `ErrorApi`.
- **Mis pedidos en el cliente**: `useMisPedidos()` y `usePedido()` calcan el mismo patrón de `useCatalogo`/`useProducto` (cache en memoria atada al token, `pedidoEnMemoria(id)` pinta el detalle al instante desde la lista de la sesión). El server nunca manda `actor` en `historialEstados` al cliente (`getMisPedidos`/`getPedidoById` proyectan sin ese campo); si se agrega un campo nuevo al historial que el taller no quiera exponer, sumarlo a la misma proyección. `codigoPedido()` (`lib/pedido.ts`) es el único lugar que deriva el código `TJ-XXXXXX`; el panel de Taller y el cliente lo llaman a partir del mismo `_id`, nunca lo formatean por su cuenta. El cliente cancela solo en `recibido` y `en_revision` y sin anticipo registrado (con dinero de por medio se habla por WhatsApp; `AccionesPedido` espeja `ESTADOS_CANCELABLES_POR_CLIENTE` del server); `usePedido().reemplazar` pinta el pedido devuelto por el PATCH sin recargar y lo cambia en la cache en memoria (`actualizarEnMemoria`, atada al token) para que la lista y el detalle no vuelvan al estado viejo, y de ese error solo el 409 muestra el texto del server, el resto usa un mensaje propio.
- **eslint-plugin-react-hooks@7 — `set-state-in-effect`**: Nueva regla que bloquea `setState` síncrono dentro del cuerpo del `useEffect`. Ya no quedan usos suprimidos: `useCatalogo.ts` deriva el estado inicial de la cache y resetea durante el render cuando cambia el token, y `ProductoDetailPage.tsx` se remonta con `key={id}` al cambiar de producto. Preferir esos dos patrones; si un caso nuevo de verdad necesita `setState` síncrono en el efecto, suprimir con `// eslint-disable-next-line react-hooks/set-state-in-effect` y documentar el motivo.
- **Navegación del panel**: dentro de `/admin` no hay encabezado de la tienda; `components/admin/BarraPanel.tsx` es la única navegación (barra morada a la izquierda, abajo en celular) y el contenido va a todo el ancho. Una sección nueva del panel se suma ahí. En la tienda, quien administra tiene una sola entrada: "Panel del taller".
- **Tablero de pedidos**: `/admin/pedidos` reparte los abiertos en cuatro etapas (`lib/tablero.ts`: etapa, urgencia, orden y la única acción de cada tarjeta, `TarjetaTaller`); los cerrados van aparte y cada uno despliega sus datos en solo lectura (`DetallePedido`, el mismo del panel). Etapas y urgencia se calculan, no se guardan, con la hora de `useAhora` (cada minuto y al volver a la pestaña; no hay un reloj por tarjeta). El orden es: lo acordado, lo pedido y lo sin fecha. Si falta algo para avanzar, la acción de la tarjeta abre el acuerdo. El color de fondo de la tarjeta se reserva para lo atrasado.
- **Panel de pedidos abiertos**: la tarjeta solo muestra quién, qué, para cuándo y la acción siguiente; al abrirla, el detalle, el saldo, colores, materiales, fotos de referencia y las acciones secundarias van a `PanelPedidos`, al lado del tablero (desde `xl`; antes, encima) con hasta cuatro pestañas.
- **Listados del panel de Taller**: el panel y el calendario piden `GET /pedidos?grupo=activos`, que llega completo en una sola lectura (`lib/listadoPedidos.ts`), y los entregados y cancelados (`grupo=cerrados`) de 50 en 50. No volver a pedir `/pedidos` sin paginar: un pedido activo antiguo quedaba fuera. El ingreso limita los intentos fallidos (10 cada 15 min por IP) y, aparte, el total (100); el registro tiene su propio limite (30). Productos (`catalog.routes.ts`) y categorias (`categorias.routes.ts`) crean cada uno su propio limitador (#122): 300 peticiones por IP cada 15 min para productos y otras 300 para categorias. Dentro de cada router, la lectura publica y las operaciones de administracion gastan el mismo cupo. En las consultas, todo valor que venga de la peticion va como `{ $eq: valor }` (`modules/consultas.test.ts`).
- Formularios de catálogo y registro: los nombres se recortan antes de validar y los mensajes que llegan a la persona viven en `server/src/lib/validacion.ts`; el resto responde "Datos inválidos". Los precios son pesos enteros mayores que 0.
- **Pedidos anteriores a la solicitud**: `contacto` y `entrega` son obligatorios en el modelo `Pedido`. Los documentos de `Pedido` creados antes de ese cambio no los tienen, así que cualquier `save()` sobre ellos (cambiar el estado, marcar el contacto, registrar un acuerdo, cancelar) lanza `ValidationError` y `errorHandler` responde 500. No hay migración en código: limpiarlos es una acción manual del usuario, en cada base que tenga pedidos (`taju-dev` y `taju-prod`), borrando esos pedidos o completándoles `contacto` y `entrega`. Tiene que hacerse antes de desplegar este server; un agente no la ejecuta (ver Manual Actions). El cliente normaliza con `normalizarPedido` (`lib/pedido.ts`) todo pedido que llega del servidor (`useMisPedidos`, `usePedido`, `AdminPedidosPage`, éxito del formulario), así un documento sin `contacto` o `entrega` no deja la pantalla en blanco; el servidor sigue fallando al guardarlos, la limpieza manual sigue siendo necesaria.
- **Concurrencia optimista en `Pedido`**: el schema usa `optimisticConcurrency: true`. Los servicios leen el pedido, validan en memoria y guardan; si otro cambio se guardó en el medio, el `save()` perdedor lanza `VersionError` y `errorHandler` responde 409 con "Este pedido cambió hace un momento... Recarga la página y vuelve a intentarlo." Todo código nuevo que escriba un `Pedido` con leer-modificar-guardar tiene que contar con ese 409.
- **Imágenes de referencia**: JPG, PNG y WebP (firma y cabecera verificadas en `server/src/middleware/upload.ts` con `server/src/lib/inspeccionarImagen.ts`: máximo 5 MB, 3 archivos, 16 MP y 4096 px de lado, sin decodificar la imagen; el navegador acepta hasta 25 MB y las reduce antes de subir, `client/src/lib/comprimirImagen.ts`). El servidor atiende como mucho 4 peticiones con fotos a la vez y 1 por cuenta (`middleware/limitarSubidasEnCurso.ts`: 503 o 429 con `Retry-After`, corta la subida que baja de ~1 KB/s o tarda más de 60 s en llegar, se salta en test), rechaza por `Content-Length` antes de leer el cuerpo y pone timeouts de cabeceras y petición (`lib/tiemposServidor.ts`). `TIPOS_IMAGEN` (`server/src/types/index.ts`) es la lista única; el modelo guarda el tipo real de cada imagen. Cada referencia guarda además su `publicId` de Cloudinary para poder borrarla (#141); los pedidos anteriores solo tienen la `url`, y todavía ningún código borra fotos de pedidos ya creados. Los mensajes de subida están duplicados en la lista blanca del cliente (`client/src/lib/errorEnvio.ts`): si cambian aquí, cambian allá.
- **Cuentas abiertas**: clientes de confianza que pagan después (colección `cuentaabiertas`, una por celular: lo anotado por el taller no tiene cuenta). La marca solo exime del anticipo al pasar a `en_produccion`; la pone el taller desde el diálogo de acuerdo (`PATCH /pedidos/:id/cuenta-abierta`). El server agrega `cuentaAbierta` a todo pedido que devuelve al panel (`marcarCuentas`, `pedidos.cuentas.service.ts`), nunca a las respuestas del cliente; una ruta nueva del panel que devuelva pedidos tiene que pasar por ahí. Los celulares de la web no se verifican: la marca se compara con el que escribió el cliente, y el taller es quien decide avanzar. El diálogo guarda la marca y el acuerdo en dos peticiones: si la segunda falla, la marca queda y el diálogo lo dice; recuerda lo que el server confirmó y, si no lo sabe, vuelve a enviarla. Una solicitud de borrado de datos incluye este registro.
- **Pedidos anotados por el taller**: `origen` es `web`, `whatsapp` o `local`. Los que no son `web` no tienen `cliente`, `producto`, `categoria`, `dimensiones`, `cantidad`, `colores` ni `materiales` (el modelo los exige solo en `web`): toda vista del panel los lee como opcionales; las del cliente nunca los reciben. Se crean y corrigen en `POST /pedidos/taller` y `PATCH /pedidos/:id/taller` (`pedidos.taller.service.ts`), nacen con `contactadoEn` y entran como `confirmado` o `en_revision` según la compuerta de siempre; con un día acordado ya vencido no se confirman. La regla de la web de "desde mañana y en hora de entrega" no les aplica (en el mostrador se anota para hoy) y el tope de 10 pendientes tampoco, porque no tienen cuenta. `fechaSinHora` marca un día sin hora: `fechaEntrega` queda a las 23:59 de Bogotá y esa hora no se muestra. No se enlazan a una cuenta por el celular, a propósito: la web no verifica celulares. `responsable` es un nombre; las cuentas por empleado están pendientes.
- **Requisitos por familia**: qué exige cada familia para aceptar una solicitud (fecha para todas, imagen de referencia para `toppers`) vive en `server/src/modules/pedidos/pedidos.requisitos.ts` y se espeja en `client/src/lib/requisitos.ts`, que además tiene la regla del celular (`REGEX_CELULAR`, `normalizarCelular`; `soloCaracteresDeCelular` filtra letras y símbolos mientras se escribe) que usa el formulario. Cambiar una sin la otra deja al formulario avisando algo distinto de lo que el server rechaza. El mínimo de unidades sale de la menor escala del producto la `fechaDeseada` tiene que ser de mañana en adelante (Bogotá) y a una hora de entrega (`HORAS_SEMANA` y `HORAS_SABADO` en `pedidos.requisitos.ts`, espejo de `HORARIO_SEMANAL`); el servidor también rechaza una `fechaDeseada` en domingo, festivo o 31 de diciembre (`modules/pedidos/diasSinServicio.ts`, espejo del cálculo del cliente); `fechaEntrega`, que acuerda el taller, sí puede caer en esos días. Topes en los dos lados: medida hasta `MEDIDA_MAXIMA_CM` (1.000 cm, sugerida o escrita; con un decimal como máximo), precios y anticipos hasta `MONTO_MAXIMO` ($100.000.000, contra errores de digitación), escalas hasta `CANTIDAD_MAXIMA` y solo en superficies, cantidad hasta `CANTIDAD_MAXIMA` (10.000) y fecha deseada o acordada hasta un año calendario en Bogotá (`limiteDeFecha` y `ultimaFechaPermitida`; el 29 de febrero cumple año el 28). El taller no puede acordar una fecha pasada nueva, pero un pedido vencido sigue editable. Los mensajes de requisitos (`MENSAJE_FECHA_PASADA`, `MENSAJE_FECHA_LEJANA`, `mensajeCantidadMinima`) van a la lista blanca del cliente (`client/src/lib/errorEnvio.ts`).
- **Formulario de pedido por momentos**: `PedidoFormPage` es solo la carcasa de cuatro momentos (qué, cómo, cuándo, repaso). El paso vive en `?paso=` y el estado en `useSolicitud` (memoria, sin `localStorage`: recargar vuelve al momento 1 vacío, igual que el token); la URL no deja saltar más allá del siguiente momento ya validado, así que `?paso=4` directo abre el 1. La fecha deseada se valida con `validarFechaDeseada` (`lib/fechaDeseada.ts`, única regla, en días con servicio y hora de Bogotá); el servidor repite domingos, festivos y `CIERRES_ADICIONALES`. El mínimo por escala y las fotos (compresión en el navegador, `lib/comprimirImagen.ts`) están espejados con el servidor: cambiar un lado sin el otro deja al formulario aceptando lo que el server rechaza. Mientras una imagen se prepara (`ZonaReferencias` avisa con `onProcesando`) el formulario no avanza ni envía. Lo que no se puede agregar (formato, HEIC del iPhone, peso, píxeles, ilegible, exceso de fotos) se avisa en un solo `AvisoImagenDialog`, con un motivo por archivo (`RazonRechazo`, `lib/inspeccionarImagen.ts`); un rechazado no ocupa lugar de los 3, y el tipo sale de los bytes y no de `File.type`. Un 400 de imagen del servidor al enviar (`razonDeErrorDeImagen`, `lib/errorEnvio.ts`, mismos textos que `upload.ts` y `cloudinary.ts`) abre ese mismo aviso desde `PedidoFormPage` sin tocar lo escrito; los 429 y 503 del tope de subidas muestran su texto en el repaso. Si la medida es personalizada lo decide solo `esMedidaPersonalizada` (`lib/validarSolicitud.ts`), que usan la validación, el momento 1, el resumen y el envío: con medidas sugeridas, no elegir tarjeta es un dato que falta, no una medida personalizada. Los mensajes de error del servidor llegan al cliente solo por la lista blanca de `lib/errorEnvio.ts`. El foco va al título del momento al cambiar de paso (no en la primera vista) y al primer campo inválido tras un intento fallido, también cuando `enviar()` devuelve al cliente a un momento anterior (react-router cambia la URL en una transición: el efecto depende de `fallos` y de `paso`); el aviso de errores se remonta con `fallos` para que se anuncie en cada intento. "Enviar mi pedido" ocupa el lugar de "Siguiente": un envío dentro de 500 ms de llegar al repaso se ignora para que un doble toque no se salte el repaso (la marca se pone en el manejador de Siguiente, no en un efecto, por la transición de la URL). `siguienteDiaConServicio` y `diasConServicio` (`lib/horario.ts`) recorren como mucho `MAX_DIAS_BUSQUEDA` y lanzan un error si la tabla de `politicas.ts` queda sin días con servicio. El botón flotante de WhatsApp no se monta en `/pedido/:id` (`Layout.tsx`): chocaría con la barra fija, y los cuatro momentos, repaso incluido, traen su enlace de dudas. La fecha deseada se elige en `TiraDias` (14 días con servicio como atajo) o en `CalendarioMes` (calendario de mes hasta `ultimaFechaPermitida`, un año); ambos usan `esDiaConServicio` y `primerDiaDisponible` de `lib/horario.ts`, y los días sin servicio quedan deshabilitados. `HojaResumen` es fija (`fija`) solo en el panel lateral.
- **Políticas del taller y promesa de contacto**: horario, plazo de contacto, anticipo y días sin respuesta viven en `client/src/lib/politicas.ts`; ningún otro archivo repite esos números. `client/src/lib/horario.ts` calcula todo en hora de Colombia (`America/Bogota`, sin horario de verano) con `Intl`, no con la zona del dispositivo: `promesaContacto()` es la única frase de "te escribimos" y `limiteDeContacto()` mide si el taller la cumplió. El horario sale de `HORARIO_SEMANAL` en `politicas.ts` (lunes a viernes de 8 a 6, sábados de 8 a 4, domingos y festivos sin servicio, confirmado por el taller el 26 dic 2026; `CIERRES_ADICIONALES` para otros cierres anuales, hoy el 31 de diciembre, repetidos en el servidor), y toda decisión de "atiende o no" pasa por `horarioDelDia` en `horario.ts`: la promesa de contacto, el límite, el día mínimo del formulario y las horas de entrega salen de ahí. Los festivos de Colombia se calculan (Pascua y Ley Emiliani, `festivosDelAnio` en `politicas.ts` y en `server/src/modules/pedidos/diasSinServicio.ts`); una reforma legal se corrige en las dos y sus tests.
- **Acceso (registro e ingreso)**: `RegistrarPage` y `LoginPage` comparten `PantallaAcceso` y la `Constancia` (decoración oculta a lectores, sin región viva que lea cada tecla; solo el éxito usa `role="status"`). El destino de origen viaja en `?redirect=` y solo se acepta si pasa `rutaDeRetorno` (`lib/retorno.ts`: ruta interna, sin `//` ni `/\`); `ProtectedRoute` (conserva solo el `pathname`) y `ProductoDetailPage` lo escriben con `conRetorno`. La validación (`lib/validarAcceso.ts`) espeja `auth.controller.ts` (nombre 2 a 120 con al menos una letra, correo, contraseña de 8 o más que no sea solo espacios): cambiar una sin la otra deja al formulario aceptando lo que el servidor rechaza. `errorDeAcceso` traduce los fallos por código HTTP (409 correo repetido en registro, 401 credenciales en ingreso, 429, 400) y el texto del servidor nunca se muestra; un código nuevo cae en el mensaje de respaldo. El ingreso nunca muestra el nombre de una cuenta existente (filtraría qué correos tienen cuenta). Tras crear la cuenta, `RegistrarPage` espera 650 ms (300 con movimiento reducido) para que se vea la constancia completa. `FormularioIngreso` es el mismo formulario de `LoginPage` y del diálogo de sesión vencida. El registro envía `aceptaDatos: true`; el servidor guarda la prueba en `Usuario.autorizacionDatos`. `/datos` (`DatosPage`) muestra `lib/politicaDatos.ts`, con los datos del responsable que TaJú confirmó publicar (nombre, dirección, teléfono y correo; nunca documentos de identidad): una prueba falla solo en los PR a `main` (`GITHUB_BASE_REF`) si vuelve a quedar un `[PENDIENTE]`. Si el texto cambia de fondo, sube `VERSION_POLITICA_DATOS` en el cliente y en el servidor.
- **Borrado de datos bajo solicitud**: `/datos` promete borrar la cuenta y los datos a quien lo pida por correo. No hay pantalla ni endpoint: lo hace a mano el responsable técnico en MongoDB (cuenta y pedidos de esa persona), salvo lo que el taller deba conservar por obligaciones legales.
- **Preguntas frecuentes y pie de página**: `/preguntas-frecuentes` (`PreguntasFrecuentesPage`) pinta `components/faq/contenido.ts`, que solo dice lo que el taller confirmó (medios de pago, sin reembolsos, tarifas de domicilio de `TARIFAS_DOMICILIO` en `lib/politicas.ts`) y no afirma tiempo de producción; los números salen de `lib/politicas.ts`, nunca se repiten ahí. `Footer` tiene cuatro bloques (marca, navegar, contacto, dónde estamos) y una franja legal.
- **Mapa del pie de página**: `Footer` incrusta el mapa de Google con un `iframe` de carga diferida (`lib/ubicacion.ts` guarda las coordenadas; la dirección en texto sale de `RESPONSABLE`, `lib/politicaDatos.ts`). Al cargarlo Google recibe la IP de la visita y puede guardar cookies: `/datos` lo nombra como proveedor, y si se agrega analítica o cookies propias hay que revisar todo junto (ver el comentario en `lib/politicaDatos.ts` y el issue #98).
- **Sesión vencida en el formulario de pedido**: un 401 al enviar abre `FormularioIngreso` en un `Dialog` sobre el formulario (no navega: el estado vive en memoria y se perdería). Si en el diálogo entra otra cuenta, la solicitud sale a nombre de la nueva: se acepta a propósito (la plataforma no admite dos sesiones a la vez y el servidor toma la identidad del token), no se avisa. El token dura 8 h. Estado en `useSolicitud` (`sesionVencida`, `cerrarSesionVencida`).
- **Vercel y las rutas de la SPA**: `client/vercel.json` reescribe toda ruta a `index.html` (el proyecto de Vercel tiene Root Directory `client`); sin ese archivo cualquier enlace directo o recarga fuera de `/` da el 404 de Vercel. `/datos` es una ruta pública más (sin sesión). El mismo archivo define los encabezados de seguridad de la SPA (nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, HSTS) y la CSP, que bloquea: si se agrega un origen externo (fuentes, imágenes, API, iframes) hay que sumarlo a la CSP y probarlo en el preview, o el navegador no lo carga. `blob:` en `img-src` es para la previsualización de las referencias. La app tiene una ruta `*` con `NotFoundPage`: las rutas nuevas se declaran antes de ella.
- **Buscadores y vista previa al compartir**: WhatsApp no ejecuta JavaScript, así que descripción, `og:*` y JSON-LD van fijos en `client/index.html` y son los mismos en todas las rutas; la dirección pública sale de `%SITIO%` (`client/vite.config.ts`, dominio de producción de Vercel). No agregar `canonical` ni `og:url` fijos: marcarían toda ruta como la portada. El título por ruta lo pone `TituloDePagina` (una ruta nueva se suma a su tabla). La imagen `public/social/taju-compartir.png` sale de `tools/imagen-compartir/compartir.html` (captura de 1200x630). `public/robots.txt` no es control de acceso.
- **ErrorBoundary**: `App.tsx` envuelve las rutas (dentro de `Layout`, así el menú sigue visible) con `ErrorBoundary` (`components/shared/`). Sin él, un error al renderizar o un chunk lazy que no carga desmonta toda la app y deja la pantalla en blanco. Se resetea al cambiar de ruta (`resetKey` = pathname). La salida "Ir al inicio" es un `<a href>` y no un `Link` a propósito: recarga y descarta cualquier estado roto.

---

## Domain Language

El dominio se nombra en español y el término es **idéntico** en el modelo de Mongoose, la ruta de Express, el tipo de TypeScript y el texto de interfaz. No hay capa de traducción entre backend y frontend. Si aparece una, es un error de diseño, no una decisión.

### Catálogo

Cuatro familias de producto. **No inventar categorías fuera de esta lista.**

| Familia | Incluye |
|---|---|
| `toppers` | Cake toppers en MDF y acrílico |
| `superficies` | Blondas de MDF grabadas, bases |
| `senaletica` | Letreros, banners, letras en vinilo, números |
| `papeleria` | Invitaciones, tarjetas tipo VIP, llaveros, cajas, vasos |

### Estados de pedido

Enum canónico. Mismo valor en base de datos, API y UI. Los valores exactos permitidos son: `recibido`, `en_revision`, `confirmado`, `en_produccion`, `listo_para_entrega`, `entregado`, `cancelado`.

```ts
type EstadoPedido =
  | 'recibido'
  | 'en_revision'
  | 'confirmado'
  | 'en_produccion'
  | 'listo_para_entrega'
  | 'entregado'
  | 'cancelado';
```

Los seis primeros son el flujo (`FLUJO_PEDIDO`, en ese orden); `cancelado` es una salida, no un paso. Etiquetas de presentación: Recibido, En revisión, Confirmado, En producción, Listo para entrega, Entregado, Cancelado. La etiqueta se deriva del valor en un solo mapa (`ETIQUETAS_ESTADO`), nunca se escribe suelta en un componente.

**Solicitud y compromiso.** Lo que el cliente envía es una solicitud: `recibido` y `en_revision` no comprometen producción. `confirmado` exige contacto registrado, fecha de entrega acordada y, si es domicilio, dirección. `en_produccion` exige anticipo registrado, salvo que el cliente esté marcado como cuenta abierta. El pedido puede guardar su precio total (`total`): el saldo es `total - pago.monto`, no se guarda, y un anticipo mayor que el total se rechaza. La plataforma no cobra: el anticipo es una constancia que registra el taller. `cancelado` sale de `recibido`, `en_revision` y `confirmado`; el cliente cancela hasta `en_revision`. WhatsApp es la conversación y la plataforma es el registro canónico: lo que se acuerde y afecte fecha, entrega o pago lo asienta el taller en el pedido.

### Vocabulario de especificación

`diametro` y `altura` en centímetros, enteros. `medida`, `referencia`, `material`, `acabado`, `personalizacion`, `fechaDeseada` (lo que pide el cliente), `fechaEntrega` (la acordada, solo la fija el taller), `nota`.

Los campos del formulario replican el vocabulario que el negocio ya usa con sus clientes. No inventar terminología nueva donde existe una compartida.

### Dos audiencias

El catálogo sirve a cliente final (unidad, alta carga emocional, necesita acompañamiento en la especificación) y a cliente profesional (volumen, escalas de precio por cantidad, necesita repetir pedidos rápido). Los productos de la familia `superficies` tienen precio por escala y cantidad mínima. Cualquier componente de precio debe soportar ambos modelos.

---

## Design Patterns and Component Reuse

### Visual system

Fuente única de verdad: `.docs/branding/04-tokens-de-diseno.md`. Los valores viven como CSS custom properties en `client/src/styles/tokens.css`, consumidas por Tailwind en `client/tailwind.config.js` via `var(--…)`. Estos dos archivos deben coincidir con el doc de tokens.

> [!NOTE]
> Marca nueva (2026-12): la paleta y el logo de `tokens.css` y `public/brand/` prevalecen sobre `.docs/branding/02` y `04` mientras esos documentos no se actualicen. No revertir el código para que coincida con ellos.

**No copiar valores de tokens a este archivo.** Duplicar la tabla aquí garantiza que se desincronice del CSS. Para cualquier valor concreto, leer el archivo de tokens.

Arquitectura de dos capas: primitivas (`--amarillo-500`, `--space-4`) y semánticas (`--accion-fondo`, `--texto-principal`). **Los componentes consumen solo la capa semántica.** Si un componente necesita una primitiva, falta un token semántico: crearlo, no usar la primitiva.

> [!IMPORTANT]
> **Dirección de interacción: Material Design 3 Expressive.** Decisión de metodología, no de identidad — se descartó neo-brutalism por "muy seco, recto y corpo" para el territorio de la marca. M3 Expressive gobierna forma (radios generosos, ya fijados en tokens) y movimiento (feedback de presión, curvas de easing), nunca color ni tipografía: esos siguen fijos e innegociables por `.docs/branding/01-identidad-de-marca.md` y `02-pautas-de-marca.md`. Implementación: `transitionTimingFunction` (`ease-estandar`/`ease-entrada`, mapeados a `--curva-estandar`/`--curva-entrada` de tokens.css) y `scale-97` como única escala de "presión" del sistema, ambos en `client/tailwind.config.js`. Todo componente interactivo nuevo (botones, chips, tarjetas) debe animarse con estos tokens — nunca con el `ease-in-out` genérico de Tailwind ni con transiciones arbitrarias. **Springs:** lo que se anima con `motion` (única librería de animación) usa `resorte()` de `client/src/lib/movimiento.ts`, con los valores de `ExpressiveMotionTokens.kt` de androidx: espacial (rebota, para posición/tamaño/giro) y efectos (sin rebote, para opacidad/color), cada uno rápido/normal/lento. CSS primero; `motion` solo para springs, efectos atados al scroll y arrastre.

Invariantes verificables:

| Regla |
|---|
| Sobre amarillo (acción) texto en tinta; sobre morado (contexto) texto blanco. Nunca blanco sobre amarillo. |
| No usar la paleta cruda de Tailwind (`bg-yellow-400`, `text-gray-600`, etc.). Todo a través de tokens semánticos. |
| No usar hexadecimales literales en componentes. Solo dentro del archivo de tokens. |
| Espaciado solo de la escala base 4. Valores admitidos: 1, 2, 3, 4, 6, 8, 12, 16, 24. Nada arbitrario. |
| Objetivo táctil mínimo 44px en botones y campos. |
| Foco visible en todo elemento interactivo. No anular con `outline: none` sin sustituto. |
| Cifras tabulares en precios y medidas (`font-variant-numeric: tabular-nums`). |

Tipografía: **Poppins** (400, 500, 600) para todo, **JetBrains Mono** para códigos de pedido e identificadores. Ambas por Google Fonts.

> [!CAUTION]
> El nombre del logo viene trazado en `public/brand/`. **Nunca componer texto vivo que lo imite.**

Solo una acción primaria por pantalla. El morado es color de contexto, nunca de acción. El turquesa solo vive en el delantal del gato. El rosa es acento afectivo, máximo una aparición por pantalla, nunca en elementos estructurales ni de sistema.

El gato entra como parte del logo. Las poses sueltas de la mascota siguen fuera (decisión de TaJú, 2026-09-27): ningún componente las usa ni les reserva espacio. En el panel de Taller (admin) no se usa el acento rosa. El criterio ahí es legibilidad operativa bajo presión de entrega.

Activos de marca en `public/brand/`:

Ver `public/brand/README.md`. Encabezados: `taju-compacto.svg`. Fondos oscuros o morados: variantes `-blanco`. Favicon: `taju-favicon.svg`.

Iconos: **Lucide React** (`lucide-react`). Trazo uniforme de 2px que combina con el contorno del logotipo. No mezclar sets ni incrustar SVG sueltos de origen distinto. Excepción: el botón flotante de WhatsApp usa el logo oficial como imagen estática en `public/terceros/whatsapp.svg` (Lucide no trae iconos de marca y el logo lleva sus colores, que no pueden ir como hexadecimales en un componente).

### Component conventions

- Antes de crear un componente nuevo, revisar los primitivos en `client/src/components/ui/`. Componentes específicos de dominio van en `catalog/`, `orders/`, o `admin/` según corresponda.
- No usar `@apply` de Tailwind para abstraer clases repetidas. Si un patrón visual se repite, extraerlo a un componente React.
- Iconos: Lucide React (`lucide-react`). Trazo uniforme de 2px. No mezclar sets ni incrustar SVG sueltos de origen distinto.
- Animaciones: respetar `prefers-reduced-motion` en cualquier transición o animación CSS.

### Naming

- Componentes: PascalCase, archivos y exports (`OrderStatusBadge.tsx`)
- Hooks: camelCase con prefijo `use` (`useOrderHistory.ts`)
- Utilities: camelCase (`formatDate.ts`)
- Tipos: interfaces en PascalCase, archivos en camelCase (`pedido.types.ts`)
- Rutas de API: lowercase con guiones (`/api/pedidos/:id/estado`)
- Variables de entorno: SCREAMING_SNAKE_CASE

---

## Commits and PRs

### Commits

Corto, directo, estilo caverna. Leer el mensaje, correlacionar con el diff. Sin storytelling. Todo commit debe llevar un mensaje y descripción explícitos: concisos, puntuales y asertivos.

Formato:
- **Título / Asunto:** `<type>: <qué cambió, máx. 72 chars>`
- **Descripción / Cuerpo (Body):** Cada commit debe incluir una descripción clara en el cuerpo del commit (separada del título por una línea en blanco) detallando el *por qué* de la modificación, las razones técnicas y el alcance del cambio, manteniendo un lenguaje conciso y con criterio sin redundancias.

Types: `feature`, `fix`, `hotfix`, `refactor`, `test`, `chore`, `docs`, `style`, `perf`

Buenos ejemplos:
```text
feature: add file type validation middleware

- Valida tipos de archivo permitidos para imágenes del catálogo (PNG, JPG, WEBP).
- Retorna 400 Bad Request si el formato no coincide con el mime-type esperado.
- Evita procesamiento innecesario antes de enviar el buffer a Cloudinary.
```

Malos patrones:
```text
feature: add comprehensive order management system with validation   <- título demasiado largo
fix: resolved an issue where the file was not being validated        <- storytelling
chore: various improvements and cleanup                              <- vago y sin cuerpo descriptivo
```

<!-- No es deseable que el entorno inyecte automáticamente una línea "Co-Authored-By: Claude Sonnet * <noreply@anthropic.com>"
     al final de los commits. No es parte del trabajo. El cuerpo del commit describe solo
     lo que cambió y por qué. -->

### Stash Workflow

Al iterar o recuperar cambios con `git stash`, preferir siempre `git stash apply` o restauración puntual dirigida vía `git checkout stash@{...} -- <ruta>` en lugar de `git stash pop`. 

`git stash pop` elimina el stash de forma destructiva inmediatamente después de aplicarlo. En operaciones automatizadas por agentes, un fallo durante el aplique o interrupción puede derivar en pérdida de cambios o estados del working tree difíciles de recuperar. Usar `apply` o `checkout` selectivo preserva la fuente de verdad en el stash hasta verificar los cambios.

### Architectural decisions

Cuando un cambio introduce una decisión de diseño no obvia, agregar un comentario de una línea junto al punto de decisión:

```ts
// [DECISION] {elección} — {por qué}. {tradeoff o acción futura}.
```

No escribir documentos ADR separados. La decisión vive con el código.

### PRs

Cada PR debe pasar: `lint` + `typecheck` + `build` + `test` (cuando el runner esté definido).

---

## Manual Actions — Do Not Touch

El agente no debe ejecutar estas acciones. Describir lo que se necesita hacer y pedirle al usuario que lo ejecute manualmente.

| Action | Why |
|---|---|
| Seed o reset de MongoDB | Mutación de datos; irreversible en producción |
| Editar `.env` o `.env.example` | Contiene secretos |
| Editar módulos de auth o JWT | Cualquier cambio afecta todas las rutas autenticadas |
| Git push, merge o deploy | Operaciones remotas irreversibles |
| Instalar nuevas dependencias | Requiere npm install + lockfile commit |

Cuando alguna de estas acciones sea necesaria, generar un bloque claro:

```text
MANUAL ACTION REQUIRED:
1. Run: {comando exacto}
2. Verify: {qué verificar}
3. Confirm before I continue with the next step
```

---

## TDD and Validation

### Test-first workflow

1. Escribir el test que define el comportamiento esperado.
2. Ejecutarlo: debe fallar (red).
3. Escribir el código mínimo para que pase (green).
4. Refactorizar si es necesario; los tests deben seguir en verde.
5. Ejecutar la suite completa antes de hacer commit.

### Test conventions

- Framework: Vitest en client (jsdom + Testing Library, setup en `client/src/test/setup.ts`) y en server (entorno node).
- Ubicación: `*.test.ts(x)` junto al archivo que prueban. Helpers compartidos en `src/test/`.
- Mocking de DB: mongodb-memory-server como `MongoMemoryReplSet` de un nodo (`server/src/test/mongo.ts`), un `beforeAll`/`afterAll` por archivo y `limpiarColecciones()` en `afterEach`. Un standalone rechaza transacciones y `crearPedido` usa una.
- Mocking de Cloudinary: interceptar el módulo de integración completo con `vi.mock('../../lib/cloudinary.js')`; nunca hacer llamadas reales en tests.
- Cobertura objetivo: por definir.
- Cada test debe ser independiente: sin estado compartido entre tests.

### Validation before claiming done

Antes de declarar el trabajo completo:

1. `npm run typecheck` — sin errores de tipos.
2. `npm run lint` — sin errores de lint.
3. `npm run test` — todos los tests pasan.
4. `npm run build` — build de producción exitoso.

Si alguno falla, corregir antes de reportar.

---

## Verify Before Fixing

Antes de implementar cualquier plan o corrección:

1. Verificar el hallazgo: leer el código actual, no suposiciones sobre él.
2. Confirmar que sigue siendo válido: el código puede haber cambiado desde que se observó el problema.
3. Si es inválido: saltar con una razón de una línea: `// [SKIP] Already handled in {file}:{line}`
4. Si es válido: corregir con cambios mínimos. No refactorizar código adyacente a menos que la corrección lo requiera.
5. Validar: ejecutar el test o comando de verificación relevante.
6. Reportar: qué se corrigió, qué se saltó y por qué.

Esto aplica a toda tarea: bug fixes, features, refactors, auditorías. Sin excepciones.

---

## Supply Chain and Dependencies

Versiones exactas en `package.json`: sin `^` ni `~`. Commitear el lockfile con cada cambio que toque el manifiesto de paquetes.

No hay dependencias cargadas desde CDN. Todo el código de terceros se instala como dependencia npm y se bundlea.

---

## Writing and Documentation

El texto en este repositorio sigue: sin emojis (se permite ASCII art discreto o caracteres ANSI cuando aportan claridad visual), sin relleno, sin vocabulario corporativo. Prosa por defecto. Separadores: coma o `|` preferidos sobre `—`; reservar `—` solo cuando ninguna alternativa cabe. Los comentarios de código explican el *por qué* y el *qué no obvio*, nunca el *cómo*. Marcadores ASCII: `[!]` peligroso, `[?]` incierto, `[x]` deprecado, `-->` redirección.

JSDoc documenta el contrato de la función: qué hace, parámetros, valor de retorno, excepciones.

### Comment style

Los comentarios suenan como un colega dejando una nota rápida: breves, conceptuales, sin explicar lo obvio.

```ts
// el cliente manda el token en memoria; si recarga, pierde la sesión — es intencional
// esDimensionPersonalizada bloquea el avance a "en produccion" hasta confirmación del admin
// subdocumento embebido intencional: preserva snapshot de categoría al momento del pedido
```

No describir lo que el código ya dice. Comentar solo cuando el contexto, la intención o una trampa no son evidentes a primera vista.

### UI copy

Fuente completa: `.docs/branding/03-voz-de-marca.md`. Reglas obligatorias para cualquier texto visible por el usuario.

Tutear siempre, sin excepción. Hablar en primera persona del plural: "te confirmamos", nunca "se confirmará" ni "TaJú confirma".

**Nunca culpar al usuario.** El error es del sistema o de la marca, jamás de quien escribe.

Los mensajes de error siguen la estructura: qué pasó, por qué importa, qué hacer. Sin signos de exclamación.

```text
MAL:  Campo obligatorio
BIEN: Nos falta el diámetro de tu torta. Sin ese dato no podemos calcular la proporción del topper.

MAL:  Ingresaste una fecha inválida
BIEN: Esa fecha ya pasó. Elige una a partir del lunes, que es lo mínimo que necesitamos para producir.

MAL:  Su pedido ha sido procesado exitosamente
BIEN: Listo, recibimos tu pedido. Te escribimos por WhatsApp para confirmarte la fecha.
```

Las etiquetas de campo dicen **qué** se pide, sin puntuación final. El texto de ayuda dice **por qué** importa.

Los botones describen la acción concreta: "Enviar mi pedido", no "Enviar". "Ver el detalle", no "Aceptar".

Prohibido: anglicismos con equivalente natural (order, checkout, cart, shipping), lenguaje corporativo vacío (soluciones integrales, calidad garantizada), lenguaje de sistema expuesto al usuario (procesar, validar, registro, transacción), voz pasiva refleja, más de un signo de exclamación por pantalla.

Excepción única: **cake topper** se mantiene en inglés. Es el término que los clientes del negocio ya usan.

Las medidas se traducen a referencia reconocible: "22 cm, el tamaño de una torta de media libra", no "22 cm" solo. Precios con separador de miles de punto y sin decimales. Medidas con espacio antes de la unidad.

En el panel de Taller el tono se apaga: funcional y neutro. Quien usa ese panel trabaja contra una fecha de entrega y cualquier ingenio verbal es ruido.
