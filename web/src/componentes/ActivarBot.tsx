import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bot, CheckCircle2, LoaderCircle } from 'lucide-react';
import { api } from '../api';
import { Hoja } from './comunes';

type Estado = { tipo: 'activando' } | { tipo: 'activo'; mensaje: string } | { tipo: 'error'; mensaje: string };

/**
 * Botón de cabecera "Activar bot": despierta al bot de WhatsApp (que hiberna cuando no se usa)
 * y muestra en una hoja cuándo está listo.
 */
export function BotonActivarBot() {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button className="btn-icono" onClick={() => setAbierta(true)} aria-label="Activar bot" title="Activar bot">
        <Bot size={22} />
      </button>
      {/* Portal: el botón vive dentro de la cabecera, que tiene texto blanco y es sticky. */}
      {abierta && createPortal(<HojaActivarBot onCerrar={() => setAbierta(false)} />, document.body)}
    </>
  );
}

function HojaActivarBot({ onCerrar }: { onCerrar: () => void }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'activando' });
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    setEstado({ tipo: 'activando' });
    api
      .despertarBot()
      .then((r) => vigente && setEstado({ tipo: 'activo', mensaje: r.mensaje }))
      .catch((e: Error) => vigente && setEstado({ tipo: 'error', mensaje: e.message }));
    return () => {
      vigente = false;
    };
  }, [intento]);

  return (
    <Hoja
      titulo="Bot de WhatsApp"
      onCerrar={onCerrar}
      acciones={
        estado.tipo === 'error' ? (
          <button className="btn principal" onClick={() => setIntento((i) => i + 1)}>
            Reintentar
          </button>
        ) : (
          <button className="btn btn-secundario principal" onClick={onCerrar} disabled={estado.tipo === 'activando'}>
            Listo
          </button>
        )
      }
    >
      {estado.tipo === 'activando' && (
        <p className="bot-estado" role="status">
          <LoaderCircle size={22} className="girando" aria-hidden="true" />
          Activando el bot… puede tardar hasta medio minuto.
        </p>
      )}
      {estado.tipo === 'activo' && (
        <p className="bot-estado ok" role="status">
          <CheckCircle2 size={22} aria-hidden="true" />
          {estado.mensaje}
        </p>
      )}
      {estado.tipo === 'error' && (
        <p className="caja error" role="alert">
          {estado.mensaje}
        </p>
      )}
      <p className="nota-suave">
        Cuando no se usa, el bot se duerme. Los mensajes que le mandaron mientras dormía no se procesan: si hace falta, mandalos
        de nuevo.
      </p>
    </Hoja>
  );
}
