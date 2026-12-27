/**
 * Lets a test choose the format Sleeper detection answers with, so a league can
 * resolve to guillotine with nothing declared before detection can say so.
 *
 * Import it (or preload it with `node --import`) before anything in src/ is
 * loaded. `globalThis.FAKE_DETECTED_FORMAT`, or the environment variable of the
 * same name, is then what `detectFormatType` in src/sleeper/normalize.mjs
 * returns; unset, the real detection answers.
 */
import { registerHooks } from 'node:module';

const SIGNATURE = 'export function detectFormatType(league) {';

if (process.env.FAKE_DETECTED_FORMAT) globalThis.FAKE_DETECTED_FORMAT = process.env.FAKE_DETECTED_FORMAT;

registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (!url.endsWith('/src/sleeper/normalize.mjs')) return loaded;
    const source = String(loaded.source);
    if (!source.includes(SIGNATURE)) throw new Error(`${url} no longer has "${SIGNATURE}" for this fixture to stub.`);
    return {
      ...loaded,
      source: source.replace(
        SIGNATURE,
        `${SIGNATURE}\n  if (globalThis.FAKE_DETECTED_FORMAT) return globalThis.FAKE_DETECTED_FORMAT;`,
      ),
    };
  },
});
