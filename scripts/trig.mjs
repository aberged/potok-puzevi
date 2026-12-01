// Writes src/sim/trig.ts: the sine of every whole degree from 0 to 90, times
// 65536, as plain integers. The simulation must give the same numbers in every
// browser, and Math.sin does not promise that (each engine approximates it in
// its own way), so the table is computed once, here, and kept in the code.
//
// Run: npm run trig

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '..', 'src', 'sim', 'trig.ts');

const values = Array.from({ length: 91 }, (_, d) => Math.round(Math.sin((d * Math.PI) / 180) * 65536));
const rows = [];
for (let i = 0; i < values.length; i += 10) rows.push(`  ${values.slice(i, i + 10).join(', ')},`);

writeFileSync(
  out,
  [
    '// Sine and cosine of whole degrees as integers times 65536 (ONE). Written by',
    '// scripts/trig.mjs (npm run trig): Math.sin is not the same in every engine,',
    '// and the simulation must be.',
    '',
    'export const ONE = 65536;',
    '',
    'const QUARTER = [',
    ...rows,
    '];',
    '',
    '/** sin(deg) * ONE, for any whole number of degrees. */',
    'export function sinDeg(deg: number): number {',
    '  const d = ((deg % 360) + 360) % 360;',
    '  if (d <= 90) return QUARTER[d];',
    '  if (d <= 180) return QUARTER[180 - d];',
    '  if (d <= 270) return -QUARTER[d - 180];',
    '  return -QUARTER[360 - d];',
    '}',
    '',
    '/** cos(deg) * ONE. */',
    'export function cosDeg(deg: number): number {',
    '  return sinDeg(deg + 90);',
    '}',
    '',
  ].join('\n'),
  'utf8',
);

console.log(`wrote ${path.relative(process.cwd(), out)}`);
