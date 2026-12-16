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

## Pendiente de definir
- Stack (web, mobile o ambas) y si hay login o se comparte por link.
- Propina: si es un gasto más o una opción tipo "% sobre el total".
- Asignación por porcentajes o unidades distintas (ej: 2/3 y 1/3) además de partes iguales.
- Si hace falta historial o reapertura de salidas finalizadas.

## Convenciones
- Código, UI y textos en español.
- La lógica de cálculo vive separada de la UI y tiene tests (el caso de referencia es el primer test).
