import type { Centavos } from './tipos';

/**
 * Reparte `total` centavos según `pesos`, sin perder ni un centavo.
 * Se toma la parte entera proporcional y el resto se reparte de a 1 centavo
 * en el orden de los pesos (orden de alta de los participantes).
 * Funciona también con totales negativos (descuentos).
 */
export function repartir(total: Centavos, pesos: number[]): Centavos[] {
  if (!Number.isInteger(total)) throw new Error('El total debe estar en centavos enteros');
  if (pesos.length === 0) return [];
  if (total < 0) return repartir(-total, pesos).map((v) => (v === 0 ? 0 : -v));

  const sumaPesos = pesos.reduce((a, b) => a + b, 0);
  if (sumaPesos <= 0) throw new Error('No hay a quién repartir');

  const partes = pesos.map((p) => Math.floor((total * p) / sumaPesos));
  let resto = total - partes.reduce((a, b) => a + b, 0);
  for (let i = 0; resto > 0; i = (i + 1) % pesos.length) {
    if (pesos[i] > 0) {
      partes[i] += 1;
      resto -= 1;
    }
  }
  return partes;
}

/** Formato es-AR: 3024650 → "$30.246,50"; 2699600 → "$26.996". */
export function formatear(centavos: Centavos): string {
  const negativo = centavos < 0;
  const abs = Math.abs(centavos);
  const enteros = Math.floor(abs / 100);
  const decimales = abs % 100;
  const conPuntos = enteros.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const texto = decimales ? `${conPuntos},${decimales.toString().padStart(2, '0')}` : conPuntos;
  return `${negativo ? '−' : ''}$${texto}`;
}

/**
 * Interpreta lo que escribe el usuario en formato argentino.
 * "9.499" → 949900, "9499,5" → 949950, "$ 19.995,00" → 1999500.
 * El punto siempre es separador de miles. Devuelve null si no es válido.
 */
export function parsear(texto: string): Centavos | null {
  const limpio = texto.replace(/[$\s]/g, '').replace(/\./g, '');
  if (limpio === '') return null;
  if (!/^-?\d+(,\d{0,2})?$/.test(limpio)) return null;
  const [enteros, dec = ''] = limpio.replace('-', '').split(',');
  const valor = parseInt(enteros, 10) * 100 + parseInt(dec.padEnd(2, '0') || '0', 10);
  return limpio.startsWith('-') ? -valor : valor;
}

/** Para precargar un input: 949900 → "9.499", 999950 → "9.999,50". */
export function aTextoInput(centavos: Centavos | null): string {
  if (centavos === null) return '';
  return formatear(centavos).replace('$', '').replace('−', '-');
}
