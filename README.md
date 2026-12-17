# Divisor de gastos: bot de WhatsApp

Rama huérfana (`whatsapp-worker`) con el bot que carga gastos desde WhatsApp en la API del divisor (rama `main`). No comparte historial con `main`.

Usa [Baileys](https://github.com/WhiskeySockets/Baileys): se conecta como un **dispositivo vinculado** de un número de WhatsApp común, así que se lo puede agregar a un grupo como a cualquier persona. No es la API oficial de Meta: usar un chip secundario, nunca un número personal, porque WhatsApp puede bloquearlo.

## Comandos

**En los grupos hay que arrobar al bot**: `@Divisor cargar-gasto birra 9.499`. Sin la mención, el mensaje se ignora aunque empiece con un comando. En un chat privado con el bot no hace falta.

| Mensaje | Qué hace |
|---|---|
| `vincular-salida <link>` | Conecta el chat (grupo o privado) con una salida. El link es el de "Compartir" (`…?s=TOKEN`). |
| `desvincular-salida` | Desconecta el chat de su salida. La salida no se borra: sigue en la app con todos sus gastos. Para cambiar de salida no hace falta: `vincular-salida` con otro link reemplaza la anterior. |
| `cargar-gasto birra 9.499` | Agrega un gasto. El precio es **por unidad** y es opcional (sin precio queda en "Sin precio"). |
| `cargar-gasto 2x pinta 9.499 para Levy, Fer` | Con cantidad y asignados (por nombre, sin importar tildes ni mayúsculas). |
| `cargar-gasto papas 19.999 para todos` | Asignado a todos los participantes. |
| `divisor-ayuda` | Muestra la ayuda. |

Si sale bien, el bot reacciona con ✅. Si falla, reacciona con ❌ y responde citando el mensaje con el motivo. Cualquier otro mensaje se ignora.

Los gastos se guardan con la API (`GET` + `PUT /api/salidas/:token` con control de versión). Si alguien guardó desde la app en el medio (409), se vuelve a leer y se reintenta, así no se pisan los cambios.

## Estructura

```
src/worker.js      # conexión a WhatsApp, health check /up, procesamiento de mensajes (de a uno)
src/comandos.js    # interpretar() y agregarGasto(): lógica pura, con tests
src/api.js         # cliente de la API del divisor
src/auth-mysql.js  # sesión de Baileys en MySQL (el disco de Laravel Cloud se borra en cada deploy)
src/db.js          # pool mysql2 y tablas wa_auth / wa_chats (se crean solas al arrancar)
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
