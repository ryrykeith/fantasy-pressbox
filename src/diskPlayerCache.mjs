/**
 * The CLI's playerCache: one JSON file per key under <dataDir>/cache, or
 * under `cacheDir` when given (the rooting command, which has no league
 * folder, uses userCacheDir()).
 *
 * `savedAt` is the file's mtime, so the one-day rule (src/playerCache.mjs)
 * sees the same age the clients always did. An unreadable file reads as no
 * entry: it is fetched again.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function createDiskPlayerCache({ dataDir, cacheDir = join(dataDir, 'cache') }) {
  const pathOf = (key) => join(cacheDir, `${key}.json`);
  return {
    async get(key) {
      const path = pathOf(key);
      if (!existsSync(path)) return null;
      try {
        return { value: JSON.parse(readFileSync(path, 'utf8')), savedAt: statSync(path).mtimeMs };
      } catch {
        return null;
      }
    },
    async set(key, value) {
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(pathOf(key), JSON.stringify(value));
    },
  };
}

/**
 * This package's folder in the operating system's cache folder, never the
 * current one: ~/Library/Caches on macOS, %LOCALAPPDATA% on Windows, else
 * $XDG_CACHE_HOME or ~/.cache.
 */
export function userCacheDir({ platform = process.platform, env = process.env, home = homedir() } = {}) {
  if (platform === 'darwin') return join(home, 'Library', 'Caches', 'fantasy-pressbox');
  if (platform === 'win32') return join(env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'fantasy-pressbox', 'Cache');
  const xdg = env.XDG_CACHE_HOME;
  return join(xdg && xdg.startsWith('/') ? xdg : join(home, '.cache'), 'fantasy-pressbox');
}
