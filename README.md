# Divisor de gastos: bot de WhatsApp

Rama huérfana (`whatsapp-worker`) con el bot que carga gastos desde WhatsApp en la API del divisor (rama `main`). No comparte historial con `main`.

Usa [Baileys](https://github.com/WhiskeySockets/Baileys): se conecta como un **dispositivo vinculado** de un número de WhatsApp común, así que se lo puede agregar a un grupo como a cualquier persona. No es la API oficial de Meta: usar un chip secundario, nunca un número personal, porque WhatsApp puede bloquearlo.

## Comandos

**En los grupos hay que arrobar al bot**: `@Divisor cargar-gasto birra 9.499`. Sin la mención, el mensaje se ignora aunque empiece con un comando. En un chat privado con el bot no hace falta.

| Mensaje | Qué hace |
|---|---|
| `crear-salida [nombre]` | Crea una salida nueva (sin nombre: "Salida DD/MM") y la conecta al chat, reemplazando la anterior. Responde con el link. |
| `vincular-salida <link>` | Conecta el chat con una salida que ya existe. El link es el de "Compartir" (`…?s=TOKEN`). Reemplaza la anterior. |
| `desvincular-salida` | Desconecta el chat de su salida. La salida no se borra: sigue en la app con todos sus gastos. |
| `sumar-participante` | Suma a quien lo manda, con su nombre de WhatsApp, y lo reconoce para lo que cargue sin nombre. Si ya había alguien con ese nombre, solo lo reconoce. |
| `sumar-participante Fer` | Suma a otra persona. |
| `soy Levy` | Para quien ya estaba en la salida con otro nombre (por ejemplo, cargado desde la app): desde ahí, lo que mande sin nombre va a Levy. |
| `cargar-gasto birra 9.499` | Agrega un gasto **de quien lo manda**. El precio es **por unidad** y es opcional (sin precio queda en "Sin precio"). |
| `cargar-gasto 2x pinta 9.499 para Levy, Fer` | Con cantidad y para otros. |
| `cargar-gasto papas 19.999 para todos` | Asignado a todos los participantes. |
| `cargar-pago 20.000` | Un pago de quien lo manda. |
| `cargar-pago 20.000 de Levy` | Un pago de otra persona. |
| `estado` | Responde con cuánto consumió y pagó cada uno, el saldo, lo pendiente (gastos sin precio, plata que falta) y el link de la salida. Si está finalizada, también las transferencias. |
| `divisor-ayuda` | Muestra la ayuda. |

**Quién es quien.** Un gasto sin `para` o un pago sin `de` se carga a nombre de quien manda el mensaje. El bot lo reconoce: 1) por `sumar-participante` (sin nombre) o `soy <nombre>`, que quedan guardados por salida; 2) si no, porque su nombre de WhatsApp coincide con el de un participante. Si no lo reconoce, rechaza el gasto y le pide que se sume.

**Nombres.** Se comparan sin tildes ni mayúsculas. Si no hay uno exacto, alcanza con una palabra cuando no hay ambigüedad: `de levy` encuentra a "Tomás Levy", pero no si también está "Juan Levy".

Si sale bien, el bot reacciona con ✅. Si falla, reacciona con ❌ y responde citando el mensaje con el motivo. Cualquier otro mensaje se ignora.

Todo se guarda con la API (`POST /api/salidas` para crear, `GET /resultado` para `estado`); los cambios, con `GET` + `PUT /api/salidas/:token` y control de versión. Si alguien guardó desde la app en el medio (409), se vuelve a leer y se reintenta, así no se pisan los cambios.

## Estructura

```
src/worker.js      # conexión a WhatsApp, health check /up, procesamiento de mensajes (de a uno)
src/comandos.js    # interpretar(), cambios sobre la salida y formatearEstado(): lógica pura, con tests
src/api.js         # cliente de la API del divisor
src/auth-mysql.js  # sesión de Baileys en MySQL (el disco de Laravel Cloud se borra en cada deploy)
src/db.js          # pool mysql2 y tablas wa_auth / wa_chats / wa_participantes (se crean solas al arrancar)
test/              # node --test
```

## Variables de entorno

| Variable | Valor |
|---|---|
| `DATABASE_URL` | La misma base `divisor_gastos` de la API. Laravel Cloud la inyecta al conectar la base. |
| `API_URL` | URL de la app del divisor, sin `/api` al final. |
| `WA_NUMERO` | Número del bot con código de país, solo dígitos (ej. `5491122334455`). |
| `PORT` | Lo define Laravel Cloud. |
| `LOG_LEVEL` | Opcional. Con `debug` loguea cada mensaje que llega (sin el texto), para diagnosticar. |

## Deploy en Laravel Cloud

1. Entorno nuevo en la app del divisor, apuntando a la rama `whatsapp-worker`. Runtime: Node.js 22 o más.
2. Build: `npm ci --audit false`. Start: `node src/worker.js` (levanta el health check en `PORT`). Health check: `/up`. Sin deploy command.
3. **Exactamente 1 réplica**, sin autoscaling, y con la **hibernación apagada**. Dos procesos con la misma sesión se desconectan entre sí, y si el entorno duerme no llegan los mensajes.
4. Conectar la base `divisor_gastos` del cluster `personal` y cargar `API_URL` y `WA_NUMERO`.
5. Primer deploy: en los logs aparece `CÓDIGO DE VINCULACIÓN: XXXX-XXXX`. En el celular del bot: WhatsApp → Dispositivos vinculados → Vincular un dispositivo → **Vincular con número de teléfono**, e ingresar el código.
6. Agregar el número del bot al grupo y mandar `vincular-salida <link>`.

Si se desvincula el dispositivo desde el celular, el bot borra la sesión y se reinicia. En los logs aparece un código nuevo.

## Si el bot no responde

1. `/up` tiene que decir `"whatsapp":"conectado"`.
2. En un grupo, el mensaje tiene que **arrobar al bot** (elegirlo de la lista que aparece al escribir `@`, no tipear el nombre a mano). En los logs de debug, `mencionaAlBot` tiene que dar `true`.
3. Los comandos se mandan **desde otro número**, no desde el celular del bot: los mensajes propios del bot se ignoran.
4. Con `LOG_LEVEL=debug`, cada mensaje que llega deja una línea `Mensaje recibido`, y cada comando reconocido, `Comando recibido`. Si no aparece nada, el mensaje no le llegó al bot.
5. En un grupo recién creado o recién vinculado, los primeros mensajes a veces no se pueden descifrar (`no se pudo descifrar`). Se arregla solo al rato.

## Desarrollo

```bash
npm install
npm test
DATABASE_URL=mysql://… API_URL=http://localhost:8787 WA_NUMERO=549… npm start
```

Para probar contra la API local: en `main`, `npm run dev` (la API queda en `localhost:8787`).
