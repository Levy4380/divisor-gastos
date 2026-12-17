import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { nuevoId } from '../almacen';
import { montoDescuento, totalGasto, formatear, type Descuento } from '@divisor/logica';
import { ElegirTicket, Hoja, InputDinero, Segmentado, Vacio, nombreDe } from './comunes';
import type { PropsSeccion } from './Participantes';

export function Descuentos({ salida, actualizar, bloqueada }: PropsSeccion) {
  const [editando, setEditando] = useState<Descuento | null>(null);

  const guardar = (d: Descuento) => {
    actualizar((s) => {
      const existe = s.descuentos.some((x) => x.id === d.id);
      return { ...s, descuentos: existe ? s.descuentos.map((x) => (x.id === d.id ? d : x)) : [...s.descuentos, d] };
    });
    setEditando(null);
  };

  return (
    <>
      {!bloqueada && (
        <button
          className="btn btn-bloque"
          disabled={salida.gastos.length === 0}
          onClick={() =>
            setEditando({
              id: nuevoId(),
              descripcion: '',
              tipo: 'porcentaje',
              valor: 0,
              gastoIds: [],
              ticketId: salida.tickets.length === 1 ? salida.tickets[0].id : null,
            })
          }
        >
          <Plus size={20} />
          Agregar descuento
        </button>
      )}
      {salida.descuentos.length === 0 && (
        <Vacio>Un descuento se aplica a los gastos que elijas, y se reparte solo entre quienes los consumieron.</Vacio>
      )}
      <ul className="lista">
        {salida.descuentos.map((d) => {
          const m = montoDescuento(d, salida);
          return (
            <li key={d.id} className={`item ${bloqueada ? '' : 'item-clic'}`} onClick={() => !bloqueada && setEditando(d)}>
              <div className="item-cuerpo">
                <span className="item-titulo">{d.descripcion}</span>
                <span className="item-sub">
                  {d.tipo === 'porcentaje' ? `${d.valor}% ` : ''}sobre {d.gastoIds.length} gasto{d.gastoIds.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="item-fin">
                {m === null ? <span className="etiqueta">faltan precios</span> : <span className="monto descuento">{formatear(m)}</span>}
                {!bloqueada && (
                  <button className="btn-icono" aria-label={`Editar ${d.descripcion}`} onClick={(e) => { e.stopPropagation(); setEditando(d); }}>
                    <Pencil size={19} />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {editando && (
        <FormDescuento
          descuento={editando}
          salida={salida}
          esNuevo={!salida.descuentos.some((d) => d.id === editando.id)}
          onGuardar={guardar}
          onBorrar={(id) => {
            actualizar((s) => ({ ...s, descuentos: s.descuentos.filter((d) => d.id !== id) }));
            setEditando(null);
          }}
          onCerrar={() => setEditando(null)}
        />
      )}
    </>
  );
}

function FormDescuento({
  descuento,
  salida,
  esNuevo,
  onGuardar,
  onBorrar,
  onCerrar,
}: {
  descuento: Descuento;
  salida: PropsSeccion['salida'];
  esNuevo: boolean;
  onGuardar: (d: Descuento) => void;
  onBorrar: (id: string) => void;
  onCerrar: () => void;
}) {
  const [d, setD] = useState(descuento);
  const [montoValido, setMontoValido] = useState(true);
  const [filtro, setFiltro] = useState('');
  const set = (c: Partial<Descuento>) => setD((x) => ({ ...x, ...c }));

  const visibles = salida.gastos.filter((g) => g.descripcion.toLowerCase().includes(filtro.trim().toLowerCase()));
  const todosVisiblesElegidos = visibles.length > 0 && visibles.every((g) => d.gastoIds.includes(g.id));
  const valorOk = d.tipo === 'porcentaje' ? d.valor > 0 && d.valor <= 100 : montoValido && d.valor > 0;
  const puedeGuardar = d.descripcion.trim() !== '' && d.gastoIds.length > 0 && valorOk;
  const vista = montoDescuento(d, salida);

  return (
    <Hoja
      titulo={esNuevo ? 'Nuevo descuento' : 'Editar descuento'}
      onCerrar={onCerrar}
      acciones={
        <>
          {!esNuevo && (
            <button type="button" className="btn btn-peligro" onClick={() => onBorrar(d.id)}>
              <Trash2 size={19} />
              Borrar
            </button>
          )}
          <button className="btn principal" type="submit" form="form-descuento" disabled={!puedeGuardar}>
            Guardar
          </button>
        </>
      }
    >
      <form
        id="form-descuento"
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (puedeGuardar) onGuardar({ ...d, descripcion: d.descripcion.trim() });
        }}
      >
        <label>
          Nombre
          <input value={d.descripcion} onChange={(e) => set({ descripcion: e.target.value })} placeholder="Descuento refill" />
        </label>
        <Segmentado
          valor={d.tipo}
          onCambio={(tipo) => tipo !== d.tipo && set({ tipo, valor: 0 })}
          opciones={[
            { id: 'porcentaje', texto: 'Porcentaje' },
            { id: 'monto', texto: 'Monto fijo' },
          ]}
        />
        {d.tipo === 'porcentaje' ? (
          <label>
            Porcentaje
            <div className="input-dinero">
              <input
                inputMode="decimal"
                value={d.valor || ''}
                placeholder="80"
                onChange={(e) => set({ valor: Math.min(100, Math.max(0, parseFloat(e.target.value.replace(',', '.')) || 0)) })}
              />
              <span>%</span>
            </div>
          </label>
        ) : (
          <label>
            Monto del descuento
            <InputDinero
              key="monto"
              valor={d.valor || null}
              onCambio={(v, ok) => {
                setMontoValido(ok);
                set({ valor: Math.abs(v ?? 0) });
              }}
            />
          </label>
        )}
        <div className="campo">
          <span>Se aplica a</span>
          <div className="fila-form">
            <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar (ej: refill)" />
            <button
              type="button"
              className="btn btn-secundario"
              onClick={() => {
                const ids = visibles.map((g) => g.id);
                set({
                  gastoIds: todosVisiblesElegidos
                    ? d.gastoIds.filter((x) => !ids.includes(x))
                    : Array.from(new Set([...d.gastoIds, ...ids])),
                });
              }}
            >
              {todosVisiblesElegidos ? 'Quitar' : 'Elegir'} {visibles.length}
            </button>
          </div>
          <ul className="lista-check">
            {visibles.map((g) => {
              const t = totalGasto(g);
              return (
                <li key={g.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={d.gastoIds.includes(g.id)}
                      onChange={(e) =>
                        set({ gastoIds: e.target.checked ? [...d.gastoIds, g.id] : d.gastoIds.filter((x) => x !== g.id) })
                      }
                    />
                    <span className="check-texto">
                      {g.descripcion}
                      <small> · {g.asignados.map((id) => nombreDe(salida.participantes, id)).join(' + ')}</small>
                    </span>
                    <span className="monto">{t === null ? '—' : formatear(t)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
        <label>
          Ticket
          <ElegirTicket tickets={salida.tickets} valor={d.ticketId} onCambio={(ticketId) => set({ ticketId })} />
        </label>
        {vista !== null && d.gastoIds.length > 0 && valorOk && (
          <p className="nota">
            Descuento total: <b>{formatear(vista)}</b>
          </p>
        )}
      </form>
    </Hoja>
  );
}
