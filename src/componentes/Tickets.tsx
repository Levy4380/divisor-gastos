import { useState } from 'react';
import { nuevoId } from '../almacen';
import { sumaTicket } from '../logica/calculo';
import { formatear } from '../logica/dinero';
import type { Centavos } from '../logica/tipos';
import { InputDinero, Vacio } from './comunes';
import type { PropsSeccion } from './Participantes';

export function Tickets({ salida, actualizar, bloqueada }: PropsSeccion) {
  const [nombre, setNombre] = useState('');
  const [total, setTotal] = useState<Centavos | null>(null);
  const [clave, setClave] = useState(0);

  return (
    <section>
      {!bloqueada && (
        <form
          className="form tarjeta"
          onSubmit={(e) => {
            e.preventDefault();
            if (!nombre.trim()) return;
            actualizar((s) => ({ ...s, tickets: [...s.tickets, { id: nuevoId(), nombre: nombre.trim(), total }] }));
            setNombre('');
            setTotal(null);
            setClave((k) => k + 1);
          }}
        >
          <div className="fila">
            <label>
              Ticket
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Mesa 23, barra…" />
            </label>
            <label>
              Total <small>(opcional)</small>
              <InputDinero key={clave} valor={null} placeholder="del ticket" onCambio={(v) => setTotal(v)} />
            </label>
          </div>
          <button className="btn" disabled={!nombre.trim()}>
            Agregar ticket
          </button>
        </form>
      )}
      {salida.tickets.length === 0 && <Vacio>Un ticket agrupa gastos y sirve para controlar que la suma coincida con lo que cobraron.</Vacio>}
      <ul className="lista">
        {salida.tickets.map((t) => {
          const suma = sumaTicket(salida, t.id);
          const cantidad = salida.gastos.filter((g) => g.ticketId === t.id).length;
          const cierra = t.total === null || t.total === suma;
          return (
            <li key={t.id} className="item">
              <div className="item-cuerpo">
                <span className="item-titulo">{t.nombre}</span>
                <span className="item-sub">
                  {cantidad} gasto{cantidad === 1 ? '' : 's'} · suman {formatear(suma)}
                </span>
              </div>
              <div className="item-fin">
                {!bloqueada ? (
                  <div className="total-ticket">
                    <InputDinero
                      valor={t.total}
                      placeholder="total"
                      onCambio={(v, ok) => ok && actualizar((s) => ({ ...s, tickets: s.tickets.map((x) => (x.id === t.id ? { ...x, total: v } : x)) }))}
                    />
                  </div>
                ) : (
                  t.total !== null && <span className="monto">{formatear(t.total)}</span>
                )}
                <span className={`etiqueta ${cierra ? 'ok' : ''}`}>{t.total === null ? 'sin total' : cierra ? 'cierra' : 'no cierra'}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
