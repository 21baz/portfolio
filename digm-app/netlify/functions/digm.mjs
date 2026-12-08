import { getStore } from '@netlify/blobs';
import { createApp } from '../../app.mjs';

export const config = { path: '/api/*' };

export default function handler(request) {
  const store = getStore({ name: 'digm-workspaces', consistency: 'strong' });
  return createApp({
    read: key => store.get(key, { type: 'json' }),
    async change(key, action) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const prior = await store.getWithMetadata(key, { type: 'json' });
        const result = await action(prior?.data ?? null);
        const options = prior ? { onlyIfMatch: prior.etag } : { onlyIfNew: true };
        if ((await store.setJSON(key, result.state, options)).modified) return result;
      }
      throw Object.assign(new Error('The workspace is busy. Please retry.'), { status: 503 });
    }
  })(request);
}
