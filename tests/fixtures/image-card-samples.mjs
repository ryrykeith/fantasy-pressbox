import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PACKAGE_ROOT } from '../../src/config.mjs';

const doc = readFileSync(join(PACKAGE_ROOT, 'docs', 'plans', 'image-cards.md'), 'utf8').replace(/\r\n/g, '\n');

/** The first JSON sample under a heading of docs/plans/image-cards.md, such as "### preview". */
export function contractSample(heading) {
  const at = doc.indexOf(`\n${heading}\n`);
  if (at === -1) throw new Error(`docs/plans/image-cards.md has no heading "${heading}".`);
  const [section] = doc.slice(at + heading.length + 2).split(/\n#{2,3} /);
  const sample = /```json\n([\s\S]*?)\n```/.exec(section);
  if (!sample) throw new Error(`docs/plans/image-cards.md has no JSON sample under "${heading}".`);
  return JSON.parse(sample[1]);
}
