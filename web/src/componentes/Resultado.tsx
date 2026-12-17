import { ArrowRight, RotateCcw } from 'lucide-react';
import { calcular, formatear, type Linea } from '@divisor/logica';
import { nombreDe } from './comunes';
import type { PropsSeccion } from './Participantes';

export function Resultado({ salida, actualizar }: PropsSeccion) {
  const r = calcular(salida);
  const { errores, advertencias } = r.validacion;
  const finalizada = salida.estado === 'finalizada';

  return (
    <>
      {errores.length > 0 && (
        <div className="caja error">
          <b>Para finalizar falta:</b>
          <ul>
            {errores.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {errores.length === 0 && advertencias.length > 0 && (
        <div className="caja advertencia">
          <ul>
            {advertencias.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      {errores.length === 0 && finalizada && (
        <section className="tarjeta" aria-label="Cómo se salda">
          <div className="tarjeta-cabecera">
            <h2>Cómo se salda</h2>
          </div>
          {r.transferencias.length === 0 ? (
            <p className="vacio">Nadie le debe nada a nadie.</p>
          ) : (
            r.transferencias.map((t, i) => (
              <div key={i} className="transferencia">
                <span className="nombre">{nombreDe(salida.participantes, t.de)}</span>
                <ArrowRight size={18} aria-label="le pasa a" />
                <span className="nombre">{nombreDe(salida.participantes, t.para)}</span>
                <span className="monto">{formatear(t.monto)}</span>
              </div>
            ))
          )}
        </section>
      )}

      {errores.length === 0 && (
        <section className="tarjeta" aria-label="Por persona">
          <div className="tarjeta-cabecera">
            <h2>{finalizada ? 'Detalle' : 'Por persona'}</h2>
            <span>+ le devuelven · − pone</span>
          </div>
          {r.lineas.map((l) => (
            <Persona key={l.participanteId} linea={l} />
          ))}
          <div className="total-fila">
            <span>Total</span>
            <span className="monto">{formatear(r.totalConsumido)}</span>
          </div>
        </section>
      )}

      {errores.length === 0 &&
        (finalizada ? (
          <button className="btn btn-secundario btn-bloque" onClick={() => actualizar((s) => ({ ...s, estado: 'abierta' }))}>
            <RotateCcw size={19} />
            Reabrir salida
          </button>
        ) : (
          <button className="btn btn-bloque" onClick={() => actualizar((s) => ({ ...s, estado: 'finalizada' }))}>
            Finalizar salida
          </button>
        ))}
    </>
  );
}

function Persona({ linea: l }: { linea: Linea }) {
  const clase = l.saldo > 0 ? 'positivo' : l.saldo < 0 ? 'negativo' : '';
  return (
    <div className="persona">
      <span className="item-titulo">{l.nombre}</span>
      <span className={`monto saldo ${clase}`}>{l.saldo === 0 ? 'en cero' : l.saldo > 0 ? `+${formatear(l.saldo)}` : formatear(l.saldo)}</span>
      <span className="detalle">
        Consumió <span className="monto">{formatear(l.consumido)}</span> · Pagó <span className="monto">{formatear(l.pagado)}</span>
      </span>
    </div>
  );
}
