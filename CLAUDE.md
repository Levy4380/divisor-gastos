# Divisor de Gastos

App para dividir los gastos de una salida entre amigos: se cargan los consumos, quién consumió qué y quién pagó qué, y al finalizar indica cuánto tiene que poner cada uno o a quién hay que devolverle.

## Conceptos

### Salida (plan)
Una juntada concreta (ej: "Patagonia Puerto Madero, 15/12"). Contiene participantes, gastos, descuentos, tickets y pagos.
Estados: `abierta` → `finalizada`. Una salida finalizada no se edita (o se reabre en forma explícita).

### Participante
Persona asignada a la salida. Solo nombre o alias (ej: Palai, Levy, Leal, Maza, Fer). Se puede agregar en cualquier momento mientras la salida esté abierta.

### Gasto (producto)
Cada cosa consumida.
- `descripcion`: "Vera IPA pinta", "Refill", "Papas Patagonia"
- `cantidad`: por defecto 1
- `precio_unitario`: **opcional**. Puede quedar sin precio, a la espera del ticket.
- `asignados`: uno o más participantes. Por defecto se divide en partes iguales (ej: papas → Palai + Levy, 50/50).
- `ticket`: opcional. Indica que el gasto forma parte de un ticket.
- `pagado_por`: opcional. Indica que ya se pagó por fuera del ticket (ej: alguien lo pagó en la barra). Esto genera un pago automático por ese monto.

### Descuento
Es un gasto más, pero con monto negativo, y **se elige a qué gastos se aplica** (ej: "Descuento refill 80%" → todos los refills).
- Puede ser un monto fijo (ej: −127.968) o un porcentaje sobre los gastos elegidos.
- El descuento se reparte entre los participantes de los gastos elegidos, en proporción a lo que cada uno consumió de esos gastos. Así, quien no tomó refills no recibe parte del descuento de refills.

### Ticket
Agrupa gastos que llegan en una misma cuenta. Sirve para:
- cargar los gastos antes y completar los precios cuando llega el ticket;
- comparar el total del ticket con la suma de sus gastos y avisar si no coinciden.

### Pago
Lo que efectivamente puso cada participante: `participante`, `monto` y, opcionalmente, el ticket o gasto que cubre. Varias personas pueden pagar un mismo ticket.

## Cálculo al finalizar

1. **Validaciones (bloqueantes):**
   - no puede haber gastos sin precio;
   - todo gasto tiene que tener al menos un asignado.
2. **Advertencias (no bloquean, pero se muestran):**
   - la suma de los pagos ≠ el total consumido (falta o sobra plata);
   - el total de un ticket ≠ la suma de sus gastos.
3. **Consumo de cada participante:** su parte de cada gasto, más su parte de cada descuento.
4. **Saldo:** `pagado − consumido`. Positivo → le tienen que devolver; negativo → tiene que poner.
5. **Liquidación:** se arma la menor cantidad de transferencias razonable (greedy: el que más debe le paga al que más tiene a favor, y así sucesivamente). El resultado se muestra como "Fer le pasa $X a Leal".

### Reglas de dinero
- Todo se calcula en **centavos enteros**, nunca en float.
- Cuando una división no cierra exacto (ej: $19.999 ÷ 2), el resto se reparte de a 1 centavo de forma determinística (por orden de alta del participante), así la suma siempre da el total exacto.
- Formato de pantalla en es-AR: `$30.246,50`.

## Caso de prueba de referencia

Salida real del 15/12/2026, con 5 participantes y un ticket de $147.982:
- 8 pintas a $9.499
- 8 refills a $19.995
- 1 descuento de −$127.968 aplicado a los refills (80% de cada refill, o sea $15.996 por refill, que queda en $3.999 neto)
- Papas $19.999 → Palai + Levy
- Papas $19.999 → Fer

Cuántas birras tomó cada uno: Palai 3, Levy 3, Leal 4, Maza 4, Fer 2.

El consumo total tiene que dar **exacto $147.982**. Asignando por promedio ($6.749 por birra), el resultado esperado es: Palai $30.246,50, Levy $30.246,50, Leal $26.996, Maza $26.996, Fer $33.497.

En `logica/src/ejemplo.ts` está cargado así: Fer, Leal y Maza tienen pinta + refill propios por cada 2 birras. Palai y Levy tienen una pinta y un refill propios cada uno, más una pinta y un refill compartidos entre los dos (equivale al promedio). El descuento se carga como 80% sobre los 8 refills. La app tiene un botón "Cargar ejemplo: Patagonia 15/12" que carga esta salida.

## Stack y estructura

Monorepo con **npm workspaces** (un solo `package-lock.json` en la raíz). Node ≥ 22.

```
logica/                 # @divisor/logica: cálculo puro en TypeScript, compartido por web y api
  src/tipos.ts          # Salida, Participante, Gasto, Descuento, Ticket, Pago
  src/dinero.ts         # repartir(), formatear(), parsear(), aTextoInput()
  src/calculo.ts        # validar(), calcular(), liquidar(), repartos(), detallePersona(), montoDescuento(), sumaTicket(), pagosEfectivos()
  src/esquema.ts        # validación de forma con zod (entrada aparte: @divisor/logica/esquema)
  src/ejemplo.ts        # caso de referencia
  src/calculo.test.ts   # 14 tests, incluido el caso de referencia
api/                    # @divisor/api: Hono + MySQL 8
  src/app.ts            # rutas (crearApp, testeable sin red)
  src/repositorio.ts    # crear/obtener/actualizar por token, control de versión (MySQL y en memoria)
  src/db.ts             # pool mysql2 con DATABASE_URL (fechas en UTC)
  src/migraciones.ts    # migraciones en orden; nunca editar una publicada, agregar al final
  src/servidor.ts       # entrada: PORT, CORS_ORIGENES, SIGTERM; sirve también el front (web/dist)
  src/front.ts          # servirFront(): estáticos + index.html para las rutas del front
  src/migrar.ts         # entrada del deploy command
  src/front.test.ts     # el front servido sin tapar la API
  src/app.test.ts       # tests de la API (incluido "Activar bot" con un fetch falso); corren en memoria y, con TEST_DATABASE_URL, también contra MySQL real
web/                    # @divisor/web: React 19 + Vite
  src/App.tsx           # elige AppLocal o AppRemoto según VITE_MODO
  src/AppLocal.tsx      # sin backend, todo en localStorage (para la página privada)
  src/AppRemoto.tsx     # con API: lista de links, abrir por ?s=TOKEN, compartir, importar locales
  src/useSalidaRemota.ts# sincronización con la API (ver abajo)
  src/api.ts            # cliente HTTP
  src/links.ts          # salidas compartidas que conoce este navegador
  src/almacen.ts        # salidas locales (localStorage `divisor-gastos:v1`)
  src/componentes/      # VistaSalida + una pestaña por archivo (Participantes, Gastos, Descuentos, Tickets, Pagos, Resultado)
  src/componentes/comunes.tsx # Hoja (modal inferior), Segmentado (2 pestañas), InputDinero, ElegirParticipantes, ElegirTicket
```

`@divisor/logica` exporta los `.ts` directamente: Vite y esbuild lo compilan dentro de cada app. `esquema.ts` (zod) se importa aparte para no meter zod en el bundle del front.

### Comandos (desde la raíz)
- `npm run dev`: API en `localhost:8787` + front en `localhost:5173` con proxy de `/api`. Sin `DATABASE_URL` la API usa datos en memoria (se pierden al reiniciar). Con `DATABASE_URL=mysql://…` usa MySQL y en desarrollo se migra sola.
- `npm test`: tests de `logica` y `api`. Para probar también contra MySQL: `TEST_DATABASE_URL=mysql://usuario:clave@127.0.0.1:3306/divisor_test npm test` (la suite **borra y recrea** las tablas de esa base).
- `npm run typecheck`: TypeScript en los tres paquetes.
- `npm run build`: `api/dist/servidor.js` + `api/dist/migrar.js` (esbuild) y `web/dist/` (estático).
- `npm run build:pagina`: un solo `web/dist-pagina/index.html` en modo local, para la página privada de Claude.
- `npm start`: corre la API compilada. `npm run migrar`: aplica migraciones (necesita `DATABASE_URL`).

### Modos del front (`VITE_MODO`)
- `remoto` (dev y producción): usa la API. `VITE_API_URL` es la URL de la API; vacía = mismo origen (en dev pasa por el proxy de Vite; en producción la sirve la misma app).
- `local` (`--mode pagina`): sin backend, datos en el navegador.

## API

Todas las rutas bajo `/api`, respuestas JSON con `Cache-Control: no-store`. Límite de cuerpo: 512 KB.

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/up` | Health check (fuera de `/api`) |
| POST | `/api/salidas` | `{ salida }` → 201 `{ token, salida, version, actualizadaEn }` |
| GET | `/api/salidas/:token` | `{ salida, version, actualizadaEn }` |
| PUT | `/api/salidas/:token` | `{ version, salida }` → 200 con la nueva versión, o 409 con lo guardado si la versión no coincide |
| GET | `/api/salidas/:token/resultado` | `calcular()` hecho en el servidor |
| POST | `/api/bot/despertar` | Despierta al bot de WhatsApp (`GET {BOT_URL}/despertar`) y espera a que se conecte: 200 `{ activo: true, mensaje }`, 503 `{ activo: false, error }` si no conecta o no hay `BOT_URL`, 502 si el worker no responde |

- **Token:** 24 bytes aleatorios en base64url (32 caracteres). En la base se guarda **solo su sha256** (`salidas.token_hash`). Un token con formato inválido devuelve 404, igual que uno inexistente.
- **Validación:** `validarForma()` revisa la forma y que las referencias (asignados, pagador, tickets, gastos de un descuento) existan dentro de la salida (400). No se puede guardar como `finalizada` una salida que no pasa `validar()` (422).
- **Logs:** método, ruta con el token enmascarado (`/salidas/***`), status y duración. Nunca se loguea un token.
- **Tabla:** `salidas(token_hash CHAR(64) pk, datos JSON, version INT, creada_en, actualizada_en DATETIME(3))` + `migraciones(nombre, aplicada_en)`, en utf8mb4.
- **Concurrencia:** el PUT hace `UPDATE … WHERE version = ?` y el `SELECT` en la misma transacción. Si no actualizó ninguna fila, es conflicto (409). Hay un test con dos guardados simultáneos.
- **En producción** (`NODE_ENV=production`) la API no arranca sin `DATABASE_URL` y no migra sola: las migraciones las corre el deploy command.
- **Bot de WhatsApp:** vive en la rama huérfana `whatsapp-worker` (otro entorno de Laravel Cloud, que hiberna). El front no le habla directo: pasa por `/api/bot/despertar`, así no hay CORS y no se expone la URL del worker.
- No hay endpoint para borrar: en la app, "Quitar de mi lista" solo olvida el link en ese navegador.

## Sincronización en el front (`useSalidaRemota`)
- Cada cambio se aplica al instante en pantalla y se guarda 400 ms después del último (PUT con la versión base).
- **Conflictos:** si otra persona guardó antes (409), se toma su versión y se **vuelven a aplicar encima los cambios propios pendientes**, y se avisa. Así, dos personas agregando cosas a la vez no se pisan.
- Si el servidor rechaza un cambio (400/422), se descarta y se vuelve a lo guardado, con aviso.
- Sin conexión: muestra "Sin conexión, reintentando…" y reintenta cada 5 s.
- Mientras no hay cambios propios pendientes, consulta cada 4 s (y al volver a la pestaña) si hay una versión nueva.
- Las salidas que estaban solo en el navegador (modo local) se pueden subir con "Subir y compartir": se crean en la API y se borran del almacenamiento local.

## Deploy en Laravel Cloud
**Una sola app Node** sirve la API y el front, en el mismo dominio. Laravel Cloud detecta Node por el `package-lock.json` de la raíz:
- **Build:** `npm ci --audit false` y `npm run build` (API en `api/dist/` y front en `web/dist/`). Sin `VITE_API_URL`: el front llama a `/api` en el mismo origen, así que no hace falta CORS.
- **Start:** `node api/dist/servidor.js`. `servirFront()` (`api/src/front.ts`) sirve `web/dist` (o `WEB_DIR`): los archivos que existen tal cual y cualquier otro GET que no sea `/api` ni `/up` devuelve `index.html`. Las rutas de `/api` que no existen siguen respondiendo el 404 en JSON. Si `web/dist` no existe, solo corre la API.
- **Deploy command:** `npm run migrar`. Health check: `/up`.
- **Base:** Laravel MySQL `divisor_gastos` en el cluster compartido `personal` (Cloud inyecta `DATABASE_URL`).
- **`BOT_URL`:** URL del worker de WhatsApp (`https://divisor-gastos-worker-wpzkch.laravel.cloud`). Sin ella, "Activar bot" responde que no está configurado.

La API escucha en `PORT` sin hostname (Cloud prueba por IPv6) y cierra limpio con `SIGTERM`. `CORS_ORIGENES` solo hace falta si alguna vez el front se publica en otro dominio.

## Interfaz (mobile primero)
El diseño de referencia está en el canvas "Divisor de gastos — flujo mobile" (artifact de Claude, slug `9f72db32-eaae-4f20-aee9-76bd3555f4d1`).
- **Íconos:** `lucide-react`. Volver, compartir, borrar, editar, duplicar, ver y quitar son botones de ícono de 44×44 con `aria-label`.
- **Cabecera + pestañas** son un solo bloque `sticky` (`.barra-superior`). Las 6 pestañas son una grilla de 6 columnas, sin scroll horizontal.
- **Todo lo que no es pantalla es una `Hoja`:** sube desde abajo (máx. 88% del alto), deja ver la pantalla detrás, scrollea por dentro y tiene los botones fijos al pie (`acciones`). Mientras está abierta, la página de atrás no scrollea. Se cierra con la X, tocando afuera o con Escape.
- **Nunca `autoFocus` en inputs:** al abrir una hoja el foco va a la hoja, así el teclado aparece solo cuando se toca un campo. La hoja guarda `onCerrar` en un ref para que el efecto de foco corra una sola vez.
- **Medidas:** radio 8 px (hojas 14 px, etiquetas 4 px). Inputs, selects y botones miden lo mismo: `--alto: 46px`.
- **Gastos:** pestañas "Con precio" / "Sin precio" debajo de "Agregar gasto". Al guardar, se muestra la pestaña donde quedó el gasto.
- **Gente:** cada persona tiene "ver" (abre sus gastos, con las mismas dos pestañas y su parte de cada descuento, vía `detallePersona()`) y "quitar" (deshabilitado si tiene gastos o pagos).
- **Tickets y pagos:** "Agregar" abre una hoja. Cada fila se edita o borra desde su hoja. Borrar un ticket deja sin ticket a sus gastos, descuentos y pagos.
- **Activar bot:** ícono de robot (`Bot`) en la cabecera de la lista y de cada salida. Abre una hoja que llama a `/api/bot/despertar` y muestra "Activando…" → "Bot activo" o el error con "Reintentar". La hoja se monta con un portal en `body`, porque el botón vive dentro de la cabecera (texto blanco, sticky). Componente: `web/src/componentes/ActivarBot.tsx`.
- **Final:** una fila por persona con el saldo a la derecha y "Consumió · Pagó" debajo. Las transferencias van en columnas fijas.

## Decisiones de implementación
- `parsear()` interpreta montos en formato argentino: el punto es **siempre** separador de miles y la coma es decimal (`"9.499"` → $9.499, `"9999,5"` → $9.999,50).
- Un gasto con `pagadoPor` genera un pago automático por su total. Se muestra en Pagos con borde punteado y no se puede borrar desde ahí.
- La liquidación solo genera transferencias entre saldos reales. Si los pagos no alcanzan, el faltante se informa como advertencia y no se inventan transferencias.
- La pestaña "Final" muestra lo que consumió y pagó cada uno, y el saldo, mientras la salida está abierta. Las transferencias aparecen al finalizar. "Reabrir salida" vuelve al estado `abierta`.
- Al borrar un gasto se lo quita también de los descuentos que lo incluían. Un participante con gastos o pagos asignados no se puede quitar.
- Sin `alert`/`confirm`/`prompt`: las confirmaciones son hojas dentro de la app, porque la página publicada corre en un frame que los bloquea.
- Compartir es por link secreto (`?s=TOKEN`), sin login: cualquiera con el link puede ver y editar.
- **Base de datos: MySQL y no Postgres**, por costo. En Laravel Cloud, MySQL Flex sale bastante menos que Serverless Postgres para este uso. La salida entera se guarda como un documento JSON, así que no hace falta nada propio de Postgres. En MySQL cada DDL hace commit implícito, así que cada migración es una sola sentencia y usa `IF NOT EXISTS`.

### Página publicada
Versión de prueba en modo local, publicada como página privada de Claude ("Divisor de gastos", slug `ac91e057-6f72-45e0-afb9-6565b23fa79c`). Para actualizarla: `npm run build:pagina` y volver a publicar `web/dist-pagina/index.html`. No puede usar la API: la página no permite pedidos a otros dominios.

## Pendiente de definir
- Propina: si es un gasto más o una opción tipo "% sobre el total".
- Asignación por porcentajes o unidades distintas (ej: 2/3 y 1/3) además de partes iguales.
- Si los links secretos vencen, o si se puede generar uno de solo lectura.
- Límite de pedidos por IP (hoy no hay rate limiting).
- Borrar una salida del servidor (hoy no se puede).

## Convenciones
- Código, UI y textos en español.
- La lógica de cálculo vive en `logica/`, separada de la UI, y tiene tests (el caso de referencia es el primer test). Todo cambio tiene que mantener `npm test` y `npm run typecheck` en verde.
- Nada de `float` para dinero: siempre centavos enteros (`Centavos = number` entero).
- Al tocar la UI, verificar en viewport de celular (390px).
- Cambios en la base: siempre una migración nueva en `api/src/migraciones.ts`.
