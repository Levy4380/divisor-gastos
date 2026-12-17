import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { calcular, formatear, totalGasto, type Pago } from '@divisor/logica';
import { nuevoId } from '../almacen';
import { ElegirParticipantes, ElegirTicket, Hoja, InputDinero, Vacio, nombreDe } from './comunes';
import type { PropsSeccion } from './Participantes';

export function Pagos({ salida, actualizar, bloqueada }: PropsSeccion) {
  const [editando, setEditando] = useState<Pago | null>(null);

  const automaticos = salida.gastos.filter((g) => g.pagadoPor && totalGasto(g) !== null);
  const r = calcular(salida);

  const guardar = (p: Pago) => {
    actualizar((s) => {
      const existe = s.pagos.some((x) => x.id === p.id);
      return { ...s, pagos: existe ? s.pagos.map((x) => (x.id === p.id ? p : x)) : [...s.pagos, p] };
    });
    setEditando(null);
  };

  const nuevo = (): Pago => ({
    id: nuevoId(),
    participanteId: '',
    monto: 0,
    ticketId: salida.tickets.length === 1 ? salida.tickets[0].id : null,
    nota: '',
  });

  return (
    <>
      {!bloqueada && (
        <button className="btn btn-bloque" disabled={salida.participantes.length === 0} onClick={() => setEditando(nuevo())}>
          <Plus size={20} />
          Agregar pago
        </button>
      )}

      {r.validacion.errores.length === 0 && (
        <p className="resumen-pagos">
          Pagado {formatear(r.totalPagado)} de {formatear(r.totalConsumido)}
        </p>
      )}

      {salida.pagos.length === 0 && automaticos.length === 0 && <Vacio>Cargá lo que puso cada uno (aunque sea uno solo que pagó todo).</Vacio>}
      <ul className="lista">
        {salida.pagos.map((p) => (
          <li key={p.id} className={`item ${bloqueada ? '' : 'item-clic'}`} onClick={() => !bloqueada && setEditando(p)}>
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
                  className="btn-icono"
                  aria-label={`Editar pago de ${nombreDe(salida.participantes, p.participanteId)}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditando(p);
                  }}
                >
                  <Pencil size={19} />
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
            <div className="item-fin" style={{ paddingRight: 10 }}>
              <span className="monto">{formatear(totalGasto(g)!)}</span>
            </div>
          </li>
        ))}
      </ul>
      {automaticos.length > 0 && <p className="nota-suave">Los pagos con borde punteado salen de gastos marcados como "ya pagado". Se cambian desde el gasto.</p>}

      {editando && (
        <FormPago
          pago={editando}
          salida={salida}
          esNuevo={!salida.pagos.some((p) => p.id === editando.id)}
          onGuardar={guardar}
          onBorrar={(id) => {
            actualizar((s) => ({ ...s, pagos: s.pagos.filter((x) => x.id !== id) }));
            setEditando(null);
          }}
          onCerrar={() => setEditando(null)}
        />
      )}
    </>
  );
}

function FormPago({
  pago,
  salida,
  esNuevo,
  onGuardar,
  onBorrar,
  onCerrar,
}: {
  pago: Pago;
  salida: PropsSeccion['salida'];
  esNuevo: boolean;
  onGuardar: (p: Pago) => void;
  onBorrar: (id: string) => void;
  onCerrar: () => void;
}) {
  const [p, setP] = useState(pago);
  const [montoValido, setMontoValido] = useState(true);
  const set = (c: Partial<Pago>) => setP((x) => ({ ...x, ...c }));
  const puedeGuardar = p.participanteId !== '' && montoValido && p.monto > 0;

  return (
    <Hoja
      titulo={esNuevo ? 'Nuevo pago' : 'Editar pago'}
      onCerrar={onCerrar}
      acciones={
        <>
          {!esNuevo && (
            <button type="button" className="btn btn-peligro" onClick={() => onBorrar(p.id)}>
              <Trash2 size={19} />
              Borrar
            </button>
          )}
          <button className="btn principal" type="submit" form="form-pago" disabled={!puedeGuardar}>
            Guardar
          </button>
        </>
      }
    >
      <form
        id="form-pago"
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (puedeGuardar) onGuardar({ ...p, nota: p.nota.trim() });
        }}
      >
        <div className="campo">
          <span>Quién pagó</span>
          <ElegirParticipantes
            uno
            participantes={salida.participantes}
            elegidos={p.participanteId ? [p.participanteId] : []}
            onCambio={(ids) => set({ participanteId: ids[0] ?? '' })}
          />
        </div>
        <label>
          Cuánto
          <InputDinero
            valor={p.monto || null}
            onCambio={(v, ok) => {
              setMontoValido(ok);
              set({ monto: ok ? Math.abs(v ?? 0) : 0 });
            }}
          />
        </label>
        <label>
          Para
          <ElegirTicket tickets={salida.tickets} valor={p.ticketId} onCambio={(ticketId) => set({ ticketId })} />
        </label>
        <label>
          Nota (opcional)
          <input value={p.nota} onChange={(e) => set({ nota: e.target.value })} placeholder="tarjeta, efectivo…" />
        </label>
      </form>
    </Hoja>
  );
}
