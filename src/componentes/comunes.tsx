import { useState, type ReactNode } from 'react';
import { aTextoInput, parsear } from '../logica/dinero';
import type { Centavos, Participante, Ticket } from '../logica/tipos';

export function Hoja({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  return (
    <div className="fondo" onClick={onCerrar}>
      <div className="hoja" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={titulo}>
        <div className="hoja-cabecera">
          <h2>{titulo}</h2>
          <button className="btn-icono" onClick={onCerrar} aria-label="Cerrar">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Input de dinero en formato argentino. Vacío = null. */
export function InputDinero({
  valor,
  onCambio,
  placeholder = '0',
  id,
}: {
  valor: Centavos | null;
  onCambio: (v: Centavos | null, valido: boolean) => void;
  placeholder?: string;
  id?: string;
}) {
  const [texto, setTexto] = useState(aTextoInput(valor));
  const invalido = texto.trim() !== '' && parsear(texto) === null;
  return (
    <div className={`input-dinero ${invalido ? 'invalido' : ''}`}>
      <span>$</span>
      <input
        id={id}
        inputMode="decimal"
        value={texto}
        placeholder={placeholder}
        onChange={(e) => {
          setTexto(e.target.value);
          const v = parsear(e.target.value);
          onCambio(v, e.target.value.trim() === '' || v !== null);
        }}
      />
    </div>
  );
}

export function ElegirParticipantes({
  participantes,
  elegidos,
  onCambio,
}: {
  participantes: Participante[];
  elegidos: string[];
  onCambio: (ids: string[]) => void;
}) {
  const todos = participantes.length > 0 && elegidos.length === participantes.length;
  return (
    <div className="chips">
      {participantes.map((p) => {
        const activo = elegidos.includes(p.id);
        return (
          <button
            type="button"
            key={p.id}
            className={`chip ${activo ? 'activo' : ''}`}
            onClick={() => onCambio(activo ? elegidos.filter((x) => x !== p.id) : [...elegidos, p.id])}
          >
            {p.nombre}
          </button>
        );
      })}
      {participantes.length > 1 && (
        <button
          type="button"
          className="chip chip-secundario"
          onClick={() => onCambio(todos ? [] : participantes.map((p) => p.id))}
        >
          {todos ? 'Ninguno' : 'Todos'}
        </button>
      )}
    </div>
  );
}

export function ElegirTicket({
  tickets,
  valor,
  onCambio,
}: {
  tickets: Ticket[];
  valor: string | null;
  onCambio: (id: string | null) => void;
}) {
  return (
    <select value={valor ?? ''} onChange={(e) => onCambio(e.target.value || null)}>
      <option value="">Sin ticket</option>
      {tickets.map((t) => (
        <option key={t.id} value={t.id}>
          {t.nombre}
        </option>
      ))}
    </select>
  );
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="vacio">{children}</p>;
}

export function nombreDe(participantes: Participante[], id: string | null) {
  return participantes.find((p) => p.id === id)?.nombre ?? '—';
}
