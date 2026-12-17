import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { calcular, formatear, salidaEjemplo, type Salida } from '@divisor/logica';
import { nuevoId, useSalidas } from './almacen';
import { VistaSalida, fechaCorta, salidaVacia } from './componentes/VistaSalida';
import { Vacio } from './componentes/comunes';

/** Modo sin backend: todo queda en el navegador (página privada de Claude). */
export default function AppLocal() {
  const { salidas, actualizar, agregar, borrar } = useSalidas();
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  const abierta = salidas.find((s) => s.id === abiertaId);

  if (abierta) {
    return (
      <VistaSalida
        salida={abierta}
        actualizar={(c) => actualizar(abierta.id, c)}
        onVolver={() => setAbiertaId(null)}
        quitar={{
          titulo: 'Borrar salida',
          explicacion: `¿Borrar "${abierta.nombre}" con todos sus gastos y pagos? No se puede deshacer.`,
          boton: 'Borrar',
          onConfirmar: () => {
            borrar(abierta.id);
            setAbiertaId(null);
          },
        }}
      />
    );
  }

  const crear = (s: Salida) => {
    agregar(s);
    setAbiertaId(s.id);
  };

  return (
    <div className="app">
      <header className="cabecera cabecera-inicio">
        <h1>Divisor de gastos</h1>
      </header>
      <main>
        <FormNuevaSalida onCrear={(nombre) => crear(salidaVacia(nuevoId(), nombre))} />
        {salidas.length === 0 && <Vacio>Todavía no hay salidas.</Vacio>}
        <ul className="lista">
          {salidas.map((s) => (
            <ItemSalida key={s.id} salida={s} onAbrir={() => setAbiertaId(s.id)} />
          ))}
        </ul>
        {!salidas.some((s) => s.id === 'ejemplo-patagonia') && (
          <button className="btn-link centrado" onClick={() => crear(salidaEjemplo())}>
            Cargar ejemplo: Patagonia 15/12
          </button>
        )}
      </main>
    </div>
  );
}

export function FormNuevaSalida({ onCrear, ocupado = false }: { onCrear: (nombre: string) => void; ocupado?: boolean }) {
  const [nombre, setNombre] = useState('');
  return (
    <form
      className="fila-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!nombre.trim() || ocupado) return;
        onCrear(nombre.trim());
        setNombre('');
      }}
    >
      <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nueva salida (ej: Birras viernes)" />
      <button className="btn" disabled={!nombre.trim() || ocupado}>
        Crear
      </button>
    </form>
  );
}

export function ItemSalida({ salida, onAbrir }: { salida: Salida; onAbrir: () => void }) {
  const r = calcular(salida);
  return (
    <li className="item item-clic" onClick={onAbrir}>
      <div className="item-cuerpo">
        <span className="item-titulo">{salida.nombre}</span>
        <span className="item-sub">
          {fechaCorta(salida.fecha)} · {salida.participantes.length} personas
        </span>
      </div>
      <div className="item-fin">
        <span className="item-apilado">
          {r.validacion.errores.length === 0 && <span className="monto">{formatear(r.totalConsumido)}</span>}
          <span className={`etiqueta ${salida.estado === 'finalizada' ? 'ok' : ''}`}>{salida.estado}</span>
        </span>
        <ChevronRight size={20} aria-hidden="true" style={{ color: 'var(--suave)' }} />
      </div>
    </li>
  );
}
