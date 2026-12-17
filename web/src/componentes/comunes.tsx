import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { aTextoInput, parsear, type Centavos, type Participante, type Ticket } from '@divisor/logica';

/**
 * Hoja que sube desde abajo y deja ver la pantalla detrás.
 * No enfoca ningún campo al abrir (así no salta el teclado): el foco va a la hoja.
 */
export function Hoja({
  titulo,
  onCerrar,
  children,
  acciones,
}: {
  titulo: string;
  onCerrar: () => void;
  children: ReactNode;
  /** Botones fijos al pie (Guardar, Borrar…). */
  acciones?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Se guarda en un ref para que el efecto corra una sola vez: si no, cada render
  // volvería a enfocar la hoja y le sacaría el foco al input que se está usando.
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    // Mientras la hoja está abierta, la pantalla de atrás no scrollea.
    const previo = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar.current();
    };
    document.addEventListener('keydown', alTeclear);
    return () => {
      document.body.style.overflow = previo;
      document.removeEventListener('keydown', alTeclear);
    };
  }, []);

  return (
    <>
      <div className="fondo" onClick={onCerrar} />
      <div className="hoja" role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} ref={ref}>
        <div className="agarre" aria-hidden="true">
          <span />
        </div>
        <div className="hoja-cabecera">
          <h2>{titulo}</h2>
          <button type="button" className="btn-icono" onClick={onCerrar} aria-label="Cerrar">
            <X size={22} />
          </button>
        </div>
        <div className="hoja-cuerpo">{children}</div>
        {acciones && <div className="hoja-acciones">{acciones}</div>}
      </div>
    </>
  );
}

/** Dos pestañas (ej: con precio / sin precio). */
export function Segmentado<T extends string>({
  opciones,
  valor,
  onCambio,
}: {
  opciones: { id: T; texto: string }[];
  valor: T;
  onCambio: (v: T) => void;
}) {
  return (
    <div className="segmentado" role="tablist">
      {opciones.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={o.id === valor} onClick={() => onCambio(o.id)}>
          {o.texto}
        </button>
      ))}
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
  uno = false,
}: {
  participantes: Participante[];
  elegidos: string[];
  onCambio: (ids: string[]) => void;
  /** Solo se puede elegir una persona. */
  uno?: boolean;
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
            aria-pressed={activo}
            onClick={() => onCambio(uno ? [p.id] : activo ? elegidos.filter((x) => x !== p.id) : [...elegidos, p.id])}
          >
            {p.nombre}
          </button>
        );
      })}
      {!uno && participantes.length > 1 && (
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
