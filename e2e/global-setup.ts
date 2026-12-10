import { API, apiLogin } from './tests/helpers';

/** Start every run from the same fictional clinic: reset the demo data through the admin API. */
export default async function globalSetup() {
  const token = await apiLogin('admin@wellmora.demo');
  const res = await fetch(`${API}/admin/reset-demo`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{}' });
  if (!res.ok) throw new Error(`reset-demo failed: ${res.status} ${await res.text()}`);
}
