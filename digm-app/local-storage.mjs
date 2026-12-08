import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function localStorage(directory) {
  const pending = new Map();
  async function read(key) {
    try { return JSON.parse(await readFile(join(directory, key + '.json'), 'utf8')); }
    catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  return {
    read,
    async change(key, action) {
      const next = (pending.get(key) ?? Promise.resolve()).catch(() => {}).then(async () => {
        const result = await action(await read(key));
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const file = join(directory, key + '.json');
        await writeFile(file + '.tmp', JSON.stringify(result.state), { mode: 0o600 });
        await rename(file + '.tmp', file);
        return result;
      });
      pending.set(key, next);
      try { return await next; }
      finally { if (pending.get(key) === next) pending.delete(key); }
    }
  };
}
