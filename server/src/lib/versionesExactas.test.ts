import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// AGENTS.md exige versiones exactas, sin ^ ni ~. Dependabot conserva el rango que ya trae el manifiesto,
// asi que un caret que entra por un PR no se corrige solo: este test lo marca en el siguiente CI.
const RAIZ = join(__dirname, '..', '..', '..');
const MANIFIESTOS = ['package.json', 'server/package.json', 'client/package.json'];
const SECCIONES = ['dependencies', 'devDependencies'] as const;

type Manifiesto = Partial<Record<(typeof SECCIONES)[number], Record<string, string>>>;

function rangosNoExactos(ruta: string): string[] {
  const pkg = JSON.parse(readFileSync(join(RAIZ, ruta), 'utf8')) as Manifiesto;
  return SECCIONES.flatMap((seccion) =>
    Object.entries(pkg[seccion] ?? {})
      .filter(([, version]) => /^[\^~]/.test(version))
      .map(([nombre, version]) => `${ruta} ${seccion}: ${nombre}@${version}`),
  );
}

describe('versiones exactas en los manifiestos', () => {
  it.each(MANIFIESTOS)('%s no usa rangos con ^ ni ~', (ruta) => {
    expect(rangosNoExactos(ruta)).toEqual([]);
  });
});
