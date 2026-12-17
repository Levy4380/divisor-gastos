# Divisor de gastos: bot de WhatsApp

Rama huérfana (`whatsapp-worker`) con el bot que maneja salidas desde WhatsApp: crear o vincular una salida, sumar participantes, cargar gastos y pagos, y ver cómo va la cuenta. Todo pasa por la API del divisor (rama `main`). Esta rama no comparte historial con `main`.

Usa [Baileys](https://github.com/WhiskeySockets/Baileys): se conecta como un **dispositivo vinculado** de un número de WhatsApp común, así que se lo puede agregar a un grupo como a cualquier persona. No es la API oficial de Meta: usar un chip secundario, nunca un número personal, porque WhatsApp puede bloquearlo.

## Uso típico en un grupo

```
@Divisor /cs Patagonia
@Divisor /sp                        (cada uno, para sumarse)
@Divisor /cg 2x pinta 9.499         (va a quien lo manda)
@Divisor /cg papas 19.999 para todos
@Divisor /cp 50.000
@Divisor /p                         (lista y arroba a todos)
@Divisor /status
@Divisor /fin                       (cierra y dice quién le pasa a quién)
```

Los precios faltantes, los descuentos y los tickets se completan desde la app, con el link que devuelven `crear-salida` y `estado`.

## Comandos

**En los grupos hay que arrobar al bot** (elegirlo de la lista que aparece al escribir `@`). Sin la mención, el mensaje se ignora aunque empiece con un comando. En un chat privado con el bot no hace falta.

| Mensaje | Atajo | Qué hace |
|---|---|---|
| `crear-salida [nombre]` | `/cs` | Crea una salida nueva (sin nombre: "Salida DD/MM", con la fecha de Argentina) y la conecta al chat, reemplazando la anterior. Responde con el link. |
| `vincular-salida <link>` | `/vs` | Conecta el chat con una salida que ya existe. El link es el de "Compartir" (`…?s=TOKEN`). Reemplaza la anterior. |
| `desvincular-salida` | `/ds` | Desconecta el chat de su salida. La salida no se borra: sigue en la app con todos sus gastos. |
| `sumar-participante` | `/sp` | Suma a quien lo manda, con su nombre de WhatsApp, y lo reconoce para lo que cargue sin nombre. Si ya había alguien con ese nombre, no lo duplica: solo lo reconoce. |
| `sumar-participante Fer` | `/sp Fer` | Suma a otra persona. Si ya hay alguien con ese nombre, lo rechaza. |
| `sumar-participante @Fer Fer` | `/sp @Fer Fer` | Suma a otra persona **arrobándola** y la deja vinculada a ese contacto (después aparece arrobada en `/p` y lo que mande sin nombre va a su cuenta). Si ya hay alguien con ese nombre, solo lo vincula. Si quedó un participante con el número como nombre, le pone el nombre. Sin nombre (`/sp @Fer`), usa su nombre de WhatsApp si el bot ya la vio escribir desde el último reinicio; si no, lo pide. |
| `finalizar-salida` | `/fin` | Finaliza la salida y responde con el resumen y las transferencias ("Fer le pasa $X a Leal"). Si falta algo (gastos sin precio o sin asignar, nadie en la salida), no la finaliza y dice qué completar. |
| `reabrir-salida` | `/reabrir` | Vuelve a abrir una salida finalizada para seguir cargando. |
| `participantes` | `/p` | Lista los participantes de la salida y **arroba** a los que tienen WhatsApp vinculado (por `/sp`, `soy` o porque su nombre de WhatsApp coincide). Los demás aparecen como "sin WhatsApp vinculado". Solo la palabra, sin nada más. |
| `soy Levy` |  | Para quien ya estaba en la salida con otro nombre (por ejemplo, cargado desde la app): desde ahí, lo que mande sin nombre va a Levy. |
| `cargar-gasto birra 9.499` | `/cg` | Agrega un gasto **de quien lo manda**. El precio es **por unidad** y es opcional (sin precio queda en "Sin precio"). Se ignoran "pesos" o "$" al final. |
| `cargar-gasto 2x pinta 9.499 para Levy, Fer` | `/cg` | Con cantidad (`2x`, `x2` o `2`) y para otros (separados por coma o "y"). |
| `cargar-gasto papas 19.999 para todos` | `/cg` | Asignado a todos los participantes. |
| `cargar-pago 20.000` | `/cp` | Un pago de quien lo manda. |
| `cargar-pago 20.000 de Levy` | `/cp` | Un pago de otra persona. |
| `estado` | `/status` | Cuánto consumió y pagó cada uno, el saldo, lo pendiente (gastos sin precio, plata que falta) y el link de la salida. Si está finalizada, también las transferencias. Solo la palabra, sin nada más. |
| `divisor-ayuda` | `/ayuda` | Muestra la ayuda. |

Los atajos funcionan igual que el comando largo: `/cp 200 de Levy` es lo mismo que `cargar-pago 200 de Levy`. Se definen en `ATAJOS` (`src/comandos.js`). **Todo lo que manda el bot (ayuda, errores, confirmaciones) muestra siempre el atajo**, nunca el comando largo; hay un test que lo controla.

Los montos van en formato argentino, igual que en la app: el punto es separador de miles y la coma es decimal (`9.499`, `9.999,50`).

**Los mensajes del bot se borran solos.** En los grupos, todo lo que el bot escribe (errores, ayuda, `/status`, `/p`, confirmaciones) se borra para todos al minuto, así el chat no se llena. Queda el aviso de WhatsApp "Se eliminó este mensaje". Las reacciones ✅/❌ y los mensajes de la gente no se tocan. En un chat privado con el bot no se borra nada. El tiempo se cambia con `BORRAR_DESPUES_SEG`. Si el bot se reinicia antes de que pase el minuto, ese mensaje queda.

Si sale bien, el bot reacciona con ✅. Si falla, reacciona con ❌ y responde citando el mensaje con el motivo. `estado` y `divisor-ayuda` responden directamente. Una salida finalizada no se puede modificar: hay que reabrirla con `/reabrir` (o desde la app).

### Quién es quien

Un gasto sin `para` o un pago sin `de` se cargan a nombre de quien manda el mensaje. El bot lo reconoce así:

1. Por `sumar-participante` (sin nombre) o `soy <nombre>`, que quedan guardados por salida.
2. Si no, porque su nombre de WhatsApp coincide con el de un participante. Desde ese momento también queda guardado.

Si no lo reconoce, rechaza el gasto y le pide que se sume o que use `soy`.

### Nombres

Se comparan sin tildes ni mayúsculas. Si no hay uno exacto, alcanza con una palabra del nombre cuando no hay ambigüedad: `de levy` encuentra a "Tomás Levy", pero no si también está "Juan Levy".

## Cómo funciona

- **API:** todo se guarda con la API del divisor. Para crear se usa `POST /api/salidas`, para `estado` se usa `GET /api/salidas/:token/resultado` (el cálculo lo hace el servidor) y los cambios se hacen con `GET` + `PUT /api/salidas/:token` con control de versión. Si alguien guardó desde la app en el medio (409), se vuelve a leer y se reintenta, así no se pisan los cambios.
- **Orden:** los mensajes se procesan de a uno, en orden de llegada.
- **Para no parecer un bot:** antes de atender un comando muestra "escribiendo…" de 1 a 4 segundos, y limita cuántos mensajes manda por minuto (por chat y en total). Si se pasa, reacciona con ⏳ o no manda nada, pero el gasto, el pago o el cambio se guardan igual. Además, no sale "en línea" al conectarse y nunca inicia conversaciones. Ver las variables `DEMORA_*` y `LIMITE_*`.
- **Privacidad:** en un grupo, WhatsApp le manda al bot todos los mensajes, como a cualquier integrante. El bot descarta todo lo que no sea un comando que lo mencione, y no guarda ni loguea el texto de los mensajes.

### Tablas

Las tablas usan la misma base que la API (`divisor_gastos`), llevan el prefijo `wa_` y se crean solas al arrancar. No usan las migraciones de `main`.

| Tabla | Qué guarda |
|---|---|
| `wa_auth` | La sesión de WhatsApp (claves de cifrado). Si se borra, hay que volver a vincular el número. |
| `wa_chats` | Qué salida está conectada a cada chat (JID del chat → token). |
| `wa_participantes` | Qué participante es cada persona de WhatsApp, por salida (token + JID de WhatsApp → id de participante). Se guarda el JID completo (`…@s.whatsapp.net` o `…@lid`) para poder arrobar. |

`wa_chats` y `wa_participantes` guardan el token de la salida tal cual, porque el bot lo necesita para llamar a la API. En la tabla `salidas` de la API, en cambio, solo se guarda su hash.

## Estructura

```
src/worker.js      # conexión a WhatsApp, /up y /despertar, procesamiento de mensajes
src/conexion.js    # detectar hibernación y qué mensajes son "en vivo"
src/comandos.js    # interpretar(), cambios sobre la salida y formatearEstado(): lógica pura, con tests
src/api.js         # cliente de la API del divisor
src/auth-mysql.js  # sesión de Baileys en MySQL (el disco de Laravel Cloud se borra en cada deploy)
src/db.js          # pool mysql2 y tablas wa_*
src/limite.js      # límites de envío por minuto y demora al azar
test/              # node --test
```

## Variables de entorno

| Variable | Valor |
|---|---|
| `DATABASE_URL` | La misma base `divisor_gastos` de la API. Laravel Cloud la inyecta al conectar la base. |
| `API_URL` | URL de la app del divisor, con o sin `/api` al final (ej. `https://divisor-gastos-production-vvmpiu.laravel.cloud`). También se usa para armar los links. |
| `WA_NUMERO` | Número del bot con código de país, solo dígitos (ej. `5491122334455`). |
| `PORT` | Lo define Laravel Cloud. |
| `URL_PUBLICA` | Opcional: la URL del worker (ej. `https://divisor-gastos-worker-wpzkch.laravel.cloud`). Si está, mientras lo usan el bot se hace un request a sí mismo cada 5 minutos, para que Laravel Cloud no lo hiberne en el medio de una salida. |
| `BORRAR_DESPUES_SEG` | Opcional, `60` por defecto. En los grupos, los mensajes de texto del bot se borran solos después de ese tiempo. `0` = no se borran. |
| `DEMORA_MIN_SEG` / `DEMORA_MAX_SEG` | Opcionales, `1` y `4` por defecto. Antes de atender cada comando, el bot muestra "escribiendo…" durante un tiempo al azar entre esos dos valores. |
| `LIMITE_TEXTOS_POR_CHAT` | Opcional, `6` por defecto. Mensajes de texto por minuto en cada chat. Pasado el límite, en vez de responder reacciona con ⏳ (el cambio igual se guarda). |
| `LIMITE_ENVIOS_POR_MINUTO` | Opcional, `30` por defecto. Envíos por minuto en total (textos y reacciones). Pasado el límite, no manda nada (el cambio igual se guarda). |
| `LOG_LEVEL` | Opcional. Con `debug`, loguea cada mensaje que llega (sin el texto), para diagnosticar. |

## Deploy en Laravel Cloud

1. Crear un entorno nuevo en la app del divisor, apuntando a la rama `whatsapp-worker`. Runtime: Node.js 22 o más.
2. Build: `npm ci --audit false`. Start: `node src/worker.js` (levanta el health check en `PORT`). Health check: `/up`. Sin deploy command.
3. **Exactamente 1 réplica**, sin autoscaling. Dos procesos con la misma sesión se desconectan entre sí.
4. Hibernación: ver abajo. Si está prendida, conviene un tiempo largo (por ejemplo, 60 minutos) y cargar `URL_PUBLICA`.
5. Conectar la base `divisor_gastos` del cluster `personal` y cargar `API_URL` y `WA_NUMERO`.
6. En el primer deploy, en los logs aparece `CÓDIGO DE VINCULACIÓN: XXXX-XXXX`. En el celular del bot: WhatsApp → Dispositivos vinculados → Vincular un dispositivo → **Vincular con número de teléfono**, e ingresar el código.
7. Agregar el número del bot al grupo y mandar `@Divisor /cs <nombre>` o `@Divisor /vs <link>`.

Si se desvincula el dispositivo desde el celular, el bot borra la sesión y se reinicia, y en los logs aparece un código nuevo. Los cambios de código se aplican redesplegando el entorno: la sesión queda en la base, así que no hace falta volver a vincular.

## Hibernación y "Activar bot"

Laravel Cloud despierta un entorno hibernado solo con un request HTTP. Los mensajes de WhatsApp no son requests (el bot mantiene una conexión abierta hacia WhatsApp), así que **mientras el worker duerme no recibe nada**. Para usarlo con hibernación:

- **`GET /despertar`**: el request despierta el entorno, y el bot rehace la conexión con WhatsApp (la que tenía antes de dormirse ya no sirve) y responde cuando está conectado, en 25 segundos como mucho:
  - `200 {"activo": true, "whatsapp": "conectado", "mensaje": "Bot activo"}`
  - `503 {"activo": false, "whatsapp": "…", "mensaje": "…"}` si no conectó a tiempo o si falta vincular el número.

  Lo llama la app del divisor con el botón "Activar bot", a través de su propia API (`POST /api/bot/despertar`), así el navegador no habla con el worker.
- **Se da cuenta solo de que durmió:** cada 5 segundos marca un "latido". Si entre dos latidos pasan más de 15 segundos, el proceso estuvo congelado, y reconecta aunque lo haya despertado otro request (por ejemplo, `/up`).
- **Solo procesa mensajes en vivo:** lo que se mandó mientras dormía (WhatsApp lo entrega al reconectar) se ignora, igual que cualquier mensaje de más de 2 minutos. Si alguien mandó un comando con el bot dormido, lo tiene que volver a mandar después de activarlo.
- **No se duerme mientras lo usan:** con `URL_PUBLICA`, cada comando hace que el bot se pegue a sí mismo (como mucho cada 5 minutos), así el tiempo de hibernación se cuenta desde el último uso. Todavía no está confirmado que Laravel Cloud cuente esos requests como actividad: si igual se duerme a los 60 minutos de haberlo activado, es por eso.

Con la hibernación apagada, nada de esto hace falta: el bot está siempre conectado.

## Si el bot no responde

1. `/despertar` (o `/up`) tiene que decir `"whatsapp":"conectado"`. Si el entorno estaba hibernado, los comandos que se mandaron antes de despertarlo no se procesan.
2. En un grupo, el mensaje tiene que **arrobar al bot** (elegirlo de la lista, no tipear el nombre a mano). En los logs de debug, `mencionaAlBot` tiene que dar `true`.
3. Los comandos se mandan **desde otro número**, no desde el celular del bot: los mensajes propios del bot se ignoran.
4. Con `LOG_LEVEL=debug`, cada mensaje que llega deja una línea `Mensaje recibido` y cada comando reconocido deja `Comando recibido`. Si no aparece nada, el mensaje no le llegó al bot.
5. En un grupo recién creado o recién vinculado, los primeros mensajes a veces no se pueden descifrar (`no se pudo descifrar`). Se arregla solo al rato.

## Desarrollo

```bash
npm install
npm test
DATABASE_URL=mysql://… API_URL=http://localhost:8787 WA_NUMERO=549… npm start
```

Para probar contra la API local: en `main`, `npm run dev` (la API queda en `localhost:8787`). Los tests de `test/` cubren la lógica pura (`comandos.js`) y no necesitan base ni red.

## Pendiente

- Comando para cargar un gasto pagado en el momento (`pagadoPor`), tickets y descuentos. Hoy se hace desde la app.
- Mencionar participantes con `@` en `para` y `de`, además de escribir el nombre.
