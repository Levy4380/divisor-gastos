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

En `src/logica/ejemplo.ts` está cargado así: Fer, Leal y Maza tienen pinta + refill propios por cada 2 birras. Palai y Levy tienen una pinta y un refill propios cada uno, más una pinta y un refill compartidos entre los dos (equivale al promedio). El descuento se carga como 80% sobre los 8 refills. La app tiene un botón "Cargar ejemplo: Patagonia 15/12" que carga esta salida.

## Stack y estructura (estado actual)

Front solo, sin backend: **React 19 + TypeScript + Vite**, tests con **Vitest**. Los datos se guardan en `localStorage` del navegador (clave `divisor-gastos:v1`), envueltos en try/catch.

```
src/
  logica/            # cálculo puro, sin React; se reusará en el backend
    tipos.ts         # Salida, Participante, Gasto, Descuento, Ticket, Pago
    dinero.ts        # repartir(), formatear(), parsear(), aTextoInput()
    calculo.ts       # validar(), calcular(), liquidar(), montoDescuento(), sumaTicket(), pagosEfectivos()
    ejemplo.ts       # caso de referencia
    calculo.test.ts  # tests (11), incluido el caso de referencia
  componentes/       # una pestaña por archivo: Participantes, Gastos, Descuentos, Tickets, Pagos, Resultado
    comunes.tsx      # Hoja (bottom sheet), InputDinero, ElegirParticipantes, ElegirTicket
  almacen.ts         # useSalidas() + persistencia en localStorage, nuevoId()
  App.tsx            # lista de salidas y vista de una salida con pestañas
  index.css          # estilos mobile-first, tema claro/oscuro (respeta data-theme)
```

### Comandos
- `npm run dev`: servidor de desarrollo en `localhost:5173` (con `--host` para abrirlo desde el celular en la misma red).
- `npm test`: corre los tests de `src/logica`.
- `npm run build`: compila **un solo `dist/index.html`** con JS y CSS inline (`vite-plugin-singlefile`, `base: './'`). Así se puede publicar como página privada de Claude.

### Decisiones de implementación
- `parsear()` interpreta montos en formato argentino: el punto es **siempre** separador de miles y la coma es decimal (`"9.499"` → $9.499, `"9999,5"` → $9.999,50).
- Un gasto con `pagadoPor` genera un pago automático por su total. Se muestra en Pagos con borde punteado y no se puede borrar desde ahí.
- La liquidación solo genera transferencias entre saldos reales. Si los pagos no alcanzan, el faltante se informa como advertencia y no se inventan transferencias.
- La pestaña "Final" muestra lo que consumió y pagó cada uno, y el saldo, mientras la salida está abierta. Las transferencias aparecen al finalizar. "Reabrir salida" vuelve al estado `abierta`.
- Al borrar un gasto se lo quita también de los descuentos que lo incluían. Un participante con gastos o pagos asignados no se puede quitar.
- Sin `alert`/`confirm`/`prompt`: las confirmaciones son hojas dentro de la app, porque la página publicada corre en un frame que los bloquea.

### Página publicada
Versión de prueba publicada como página privada de Claude ("Divisor de gastos", slug `ac91e057-6f72-45e0-afb9-6565b23fa79c`). Para actualizarla hay que hacer `npm run build` y volver a publicar `dist/index.html`. Lo que cada uno carga ahí queda en su propio navegador.

## Próximo paso: backend

Decidido:
- **Compartir por link secreto:** cada salida tiene un token largo y aleatorio en la URL. Cualquiera con el link puede verla y editarla. No hay login por ahora.
- **Backend en Node:** Hono + Postgres, en TypeScript, reusando `src/logica` para validar y calcular en el servidor.
- **Monorepo** con `web/` (el front actual) y `api/`, con el cálculo y los tipos compartidos.
- **Hosting en Laravel Cloud**, que desde dic-2026 soporta apps Node y sitios estáticos y detecta monorepos: el front va como sitio estático y la API como app Node.

Al migrar, lo guardado en `localStorage` debería poder importarse a una salida compartida.

## Pendiente de definir
- Propina: si es un gasto más o una opción tipo "% sobre el total".
- Asignación por porcentajes o unidades distintas (ej: 2/3 y 1/3) además de partes iguales.
- Si los links secretos vencen, o si se puede generar uno de solo lectura.
- Cómo se resuelven ediciones simultáneas de dos personas sobre la misma salida.

## Convenciones
- Código, UI y textos en español.
- La lógica de cálculo vive separada de la UI y tiene tests (el caso de referencia es el primer test). Todo cambio en `src/logica` tiene que mantener `npm test` en verde.
- Nada de `float` para dinero: siempre centavos enteros (`Centavos = number` entero).
- Al tocar la UI, verificar en viewport de celular (390px).
