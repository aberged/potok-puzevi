// Writes src/views/icons.ts from Heroicons, the set Potok's page draws with:
// the outline ones at 24x24 with a 1.5 stroke. It reads the `heroicons`
// package (a dev dependency), or potok-ide's deps/heroicons when potok-ide is
// next to this project. Heroicons is MIT licensed by Tailwind Labs; its notice
// goes into the file it writes and is in THIRD_PARTY_NOTICES.md.
//
// Run: npm run icons

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.join(root, 'src', 'views', 'icons.ts');

const sources = [
  path.resolve(root, '..', 'potok-ide', 'deps', 'heroicons', 'optimized', '24', 'outline'),
  path.join(root, 'node_modules', 'heroicons', '24', 'outline'),
];
const dir = sources.find((candidate) => existsSync(candidate));
if (!dir) {
  console.error('Heroicons not found: run `npm install` first.');
  process.exit(1);
}

const OUTLINE = {
  close: 'x-mark',
  back: 'arrow-left',
  plus: 'plus',
  play: 'play',
  eye: 'eye',
  flag: 'flag',
  trophy: 'trophy',
  clock: 'clock',
  rotate: 'arrow-path',
  users: 'user-group',
  person: 'user',
  info: 'information-circle',
  warning: 'exclamation-triangle',
  check: 'check',
  right: 'chevron-right',
  down: 'chevron-down',
  login: 'arrow-right-end-on-rectangle',
  logout: 'arrow-left-start-on-rectangle',
  fire: 'fire',
  bolt: 'bolt',
  forward: 'forward',
  plusCircle: 'plus-circle',
  minusCircle: 'minus-circle',
  arrowsPointing: 'arrows-pointing-out',
};

// Kept by the bundler as a legal comment, so the build carries it too.
const NOTICE = `/**
 * @license Heroicons, https://github.com/tailwindlabs/heroicons
 *
 * MIT License
 *
 * Copyright (c) Tailwind Labs, Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
`;

function paths(file) {
  if (!existsSync(file)) {
    console.error(`${file} is missing`);
    process.exit(1);
  }
  const found = [...readFileSync(file, 'utf8').matchAll(/\sd="([^"]+)"/g)].map((match) => match[1]);
  if (found.length === 0) {
    console.error(`no path in ${file}`);
    process.exit(1);
  }
  return found;
}

const lines = Object.entries(OUTLINE).map(([name, hero]) => `  ${name}: '${paths(path.join(dir, `${hero}.svg`)).join(' ')}',`);

writeFileSync(
  out,
  [
    "// Icons from Heroicons, the set Potok's page draws with: the outline ones at",
    '// 24x24 with a 1.5 stroke. Written by scripts/icons.mjs (npm run icons).',
    '',
    NOTICE,
    "import { html, type TemplateResult } from 'lit-html';",
    '',
    'const PATHS = {',
    ...lines,
    '};',
    '',
    'export type IconName = keyof typeof PATHS;',
    '',
    "export function icon(name: IconName, className = 'size-5'): TemplateResult {",
    '  return html`<svg',
    '    class=${className}',
    '    viewBox="0 0 24 24"',
    '    fill="none"',
    '    stroke="currentColor"',
    '    stroke-width="1.5"',
    '    stroke-linecap="round"',
    '    stroke-linejoin="round"',
    '    aria-hidden="true"',
    '  ><path d=${PATHS[name]}></path></svg>`;',
    '}',
    '',
  ].join('\n'),
  'utf8',
);

console.log(`wrote ${path.relative(root, out)}: ${lines.length} icons from ${path.relative(root, dir)}`);
