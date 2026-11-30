import { getAppDeployClient } from './appdeploy';

// Local development adapter. AppDeploy exposes the same routes in its managed runtime.
export const api = {
  async get(path: string, params?: Record<string, string | number>) {
    let client;
    try {
      client = await getAppDeployClient();
    } catch { /* Local Vite runs without AppDeploy's injected import map. */ }
    if (client) return client.api.get(path, { params });
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Request failed: ${response.status}`);
    return { data: await response.json() };
  },
  async post(path: string, body: unknown) {
    let client;
    try {
      client = await getAppDeployClient();
    } catch { /* Local Vite runs without AppDeploy's injected import map. */ }
    if (client) return client.api.post(path, body);
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`Request failed: ${response.status}`);
    return { data: await response.json() };
  },
};
