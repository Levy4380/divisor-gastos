import { useState } from 'react';
import { nuevoId } from '../almacen';
import { calcular, totalGasto } from '../logica/calculo';
import { formatear } from '../logica/dinero';
import type { Centavos } from '../logica/tipos';
import { ElegirTicket, InputDinero, Vacio, nombreDe } from './comunes';
import type { PropsSeccion } from './Participantes';

export function Pagos({ salida, actualizar, bloqueada }: PropsSeccion) {
  const [quien, setQuien] = useState('');
  const [monto, setMonto] = useState<Centavos | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(salida.tickets[0]?.id ?? null);
  const [nota, setNota] = useState('');
  const [clave, setClave] = useState(0);

  const automaticos = salida.gastos.filter((g) => g.pagadoPor && totalGasto(g) !== null);
  const r = calcular(salida);
  const puede = quien !== '' && monto !== null && monto > 0;

  return (
    <section>
      {!bloqueada && (
        <form
          className="form tarjeta"
          onSubmit={(e) => {
            e.preventDefault();
            if (!puede) return;
            actualizar((s) => ({
              ...s,
              pagos: [...s.pagos, { id: nuevoId(), participanteId: quien, monto: monto!, ticketId, nota: nota.trim() }],
            }));
            setMonto(null);
            setNota('');
            setClave((k) => k + 1);
          }}
        >
          <div className="fila">
            <label>
              Quién pagó
              <select value={quien} onChange={(e) => setQuien(e.target.value)}>
                <option value="">Elegir…</option>
                {salida.participantes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Cuánto
              <InputDinero key={clave} valor={null} onCambio={(v) => setMonto(v)} />
            </label>
          </div>
          <div className="fila">
            <label>
              Para
              <ElegirTicket tickets={salida.tickets} valor={ticketId} onCambio={setTicketId} />
            </label>
            <label>
              Nota <small>(opcional)</small>
              <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="tarjeta, efectivo…" />
            </label>
          </div>
          <button className="btn" disabled={!puede}>
            Agregar pago
          </button>
        </form>
      )}

      {r.validacion.errores.length === 0 && (
        <p className="resumen-pagos">
          Pagado {formatear(r.totalPagado)} de {formatear(r.totalConsumido)}
        </p>
      )}

      {salida.pagos.length === 0 && automaticos.length === 0 && <Vacio>Cargá lo que puso cada uno (aunque sea uno solo que pagó todo).</Vacio>}
      <ul className="lista">
        {salida.pagos.map((p) => (
          <li key={p.id} className="item">
            <div className="item-cuerpo">
              <span className="item-titulo">{nombreDe(salida.participantes, p.participanteId)}</span>
              <span className="item-sub">
                {p.ticketId ? salida.tickets.find((t) => t.id === p.ticketId)?.nombre : 'Sin ticket'}
                {p.nota && ` · ${p.nota}`}
              </span>
            </div>
            <div className="item-fin">
              <span className="monto">{formatear(p.monto)}</span>
              {!bloqueada && (
                <button
                  className="btn-link peligro"
                  onClick={() => actualizar((s) => ({ ...s, pagos: s.pagos.filter((x) => x.id !== p.id) }))}
                  aria-label="Borrar pago"
                >
                  ✕
                </button>
              )}
            </div>
          </li>
        ))}
        {automaticos.map((g) => (
          <li key={g.id} className="item automatico">
            <div className="item-cuerpo">
              <span className="item-titulo">{nombreDe(salida.participantes, g.pagadoPor)}</span>
              <span className="item-sub">Pagó aparte: {g.descripcion}</span>
            </div>
            <div className="item-fin">
              <span className="monto">{formatear(totalGasto(g)!)}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
