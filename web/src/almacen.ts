import { useCallback, useEffect, useState } from 'react';
import type { Salida } from '@divisor/logica';

const CLAVE = 'divisor-gastos:v1';

function leer(): Salida[] {
  try {
    const crudo = localStorage.getItem(CLAVE);
    return crudo ? (JSON.parse(crudo) as Salida[]) : [];
  } catch {
    return [];
  }
}

function guardar(salidas: Salida[]) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(salidas));
  } catch {
    // Sin almacenamiento disponible: la app sigue funcionando en memoria.
  }
}

export function nuevoId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function useSalidas() {
  const [salidas, setSalidas] = useState<Salida[]>(leer);

  useEffect(() => guardar(salidas), [salidas]);

  const actualizar = useCallback((id: string, cambio: (s: Salida) => Salida) => {
    setSalidas((todas) => todas.map((s) => (s.id === id ? cambio(s) : s)));
  }, []);

  const agregar = useCallback((s: Salida) => setSalidas((todas) => [s, ...todas]), []);
  const borrar = useCallback((id: string) => setSalidas((todas) => todas.filter((s) => s.id !== id)), []);

  return { salidas, actualizar, agregar, borrar };
}
