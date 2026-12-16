import { calcular } from '../logica/calculo';
import { formatear } from '../logica/dinero';
import { nombreDe } from './comunes';
import type { PropsSeccion } from './Participantes';

export function Resultado({ salida, actualizar }: PropsSeccion) {
  const r = calcular(salida);
  const { errores, advertencias } = r.validacion;
  const finalizada = salida.estado === 'finalizada';

  return (
    <section>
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

      {errores.length === 0 && (
        <>
          <div className="tarjeta">
            <div className="tabla-resultado">
              <span className="th">Quién</span>
              <span className="th num">Consumió</span>
              <span className="th num">Pagó</span>
              <span className="th num">Saldo</span>
              {r.lineas.map((l) => (
                <Fila key={l.participanteId} nombre={l.nombre} consumido={l.consumido} pagado={l.pagado} saldo={l.saldo} />
              ))}
              <span className="tf">Total</span>
              <span className="tf num">{formatear(r.totalConsumido)}</span>
              <span className="tf num">{formatear(r.totalPagado)}</span>
              <span className="tf num" />
            </div>
          </div>

          {finalizada ? (
            <div className="tarjeta">
              <h3>Cómo se salda</h3>
              {r.transferencias.length === 0 ? (
                <p className="vacio">Nadie le debe nada a nadie.</p>
              ) : (
                <ul className="transferencias">
                  {r.transferencias.map((t, i) => (
                    <li key={i}>
                      <b>{nombreDe(salida.participantes, t.de)}</b> le pasa <span className="monto">{formatear(t.monto)}</span> a{' '}
                      <b>{nombreDe(salida.participantes, t.para)}</b>
                    </li>
                  ))}
                </ul>
              )}
              <button className="btn btn-secundario btn-bloque" onClick={() => actualizar((s) => ({ ...s, estado: 'abierta' }))}>
                Reabrir salida
              </button>
            </div>
          ) : (
            <button className="btn btn-bloque btn-grande" onClick={() => actualizar((s) => ({ ...s, estado: 'finalizada' }))}>
              Finalizar salida
            </button>
          )}
        </>
      )}
    </section>
  );
}

function Fila({ nombre, consumido, pagado, saldo }: { nombre: string; consumido: number; pagado: number; saldo: number }) {
  return (
    <>
      <span>{nombre}</span>
      <span className="num">{formatear(consumido)}</span>
      <span className="num">{formatear(pagado)}</span>
      <span className={`num ${saldo > 0 ? 'positivo' : saldo < 0 ? 'negativo' : ''}`}>
        {saldo === 0 ? '—' : saldo > 0 ? `+${formatear(saldo)}` : formatear(saldo)}
      </span>
    </>
  );
}
