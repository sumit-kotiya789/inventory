import { API_URL, authHeaders } from './api';

/** Owner: download a CSV report as a file in the browser. */
export async function exportCsv(query: string, name: string) {
  const res = await fetch(`${API_URL}/reports/export.csv?${query}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
