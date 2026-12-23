import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Pisos de avisos ya corregidos: un merge o un lockfile regenerado no puede devolvernos a ellos.
const PISOS: { paquete: string; mayor?: number; minima: string }[] = [
  { paquete: 'mongodb', minima: '7.9.0' }, // GHSA-qmhq-mh7j-xr7c, GHSA-77w5-j825-v4qm, GHSA-c5cf-gf4q-92vj
  { paquete: 'semver', mayor: 6, minima: '6.3.2' }, // GHSA-rfgr-cjwv-66j6
  { paquete: 'semver', mayor: 7, minima: '7.8.6' },
];

const lock = readFileSync(join(__dirname, '..', '..', '..', 'pnpm-lock.yaml'), 'utf8');

function resueltas(paquete: string): string[] {
  return [...lock.matchAll(new RegExp(`^  ${paquete}@(\\d+\\.\\d+\\.\\d+)`, 'gm'))].map((m) => m[1]!);
}

const comparar = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

describe('dependencias sin vulnerabilidades conocidas', () => {
  it.each(PISOS)('$paquete $mayor resuelve desde $minima', ({ paquete, mayor, minima }) => {
    const versiones = resueltas(paquete).filter((v) => mayor === undefined || v.startsWith(`${mayor}.`));
    expect(versiones.filter((v) => comparar(v, minima) < 0)).toEqual([]);
  });

  it('encuentra los paquetes que vigila en el lockfile', () => {
    expect(resueltas('mongodb').length).toBeGreaterThan(0);
  });
});
