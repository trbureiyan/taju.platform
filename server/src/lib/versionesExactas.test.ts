import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// AGENTS.md exige versiones exactas, sin ^ ni ~. Dependabot conserva el rango que ya trae el manifiesto,
// asi que un caret que entra por un PR no se corrige solo: este test lo marca en el siguiente CI.
const RAIZ = join(__dirname, '..', '..', '..');
const MANIFIESTOS = ['package.json', 'server/package.json', 'client/package.json'];
const SECCIONES = ['dependencies', 'devDependencies'] as const;

type Manifiesto = Partial<Record<(typeof SECCIONES)[number], Record<string, string>>>;

// la expresion oficial de semver.org: descarta rangos (^, ~, >=, 19.x, *) y tambien versiones mal formadas
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*)(\.(0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*))*)?(\+[\da-zA-Z-]+(\.[\da-zA-Z-]+)*)?$/;
const esExacta = (version: string) => SEMVER.test(version);

function rangosNoExactos(ruta: string): string[] {
  const pkg = JSON.parse(readFileSync(join(RAIZ, ruta), 'utf8')) as Manifiesto;
  return SECCIONES.flatMap((seccion) =>
    Object.entries(pkg[seccion] ?? {})
      .filter(([, version]) => !esExacta(version))
      .map(([nombre, version]) => `${ruta} ${seccion}: ${nombre}@${version}`),
  );
}

describe('versiones exactas en los manifiestos', () => {
  it('solo acepta una version completa', () => {
    expect(['19.3.1', '8.0.0-rc.1'].map(esExacta)).toEqual([true, true]);
    expect(['^19.3.1', '~19.3.1', '>=19.3.1', '19.x', '*', '01.2.3', '1.2.3-01', '1.2.3-..'].filter(esExacta)).toEqual([]);
  });

  it.each(MANIFIESTOS)('%s no usa rangos con ^ ni ~', (ruta) => {
    expect(rangosNoExactos(ruta)).toEqual([]);
  });
});
