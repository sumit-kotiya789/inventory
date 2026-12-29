import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { API_URL, authHeaders } from './api';

/** Owner: download a CSV report, then open the phone's share sheet (WhatsApp, Drive, Gmail, Excel…). The web build uses export.web.ts. */
export async function exportCsv(query: string, name: string) {
  const file = await File.downloadFileAsync(`${API_URL}/reports/export.csv?${query}`, new File(Paths.cache, name), { headers: authHeaders(), idempotent: true });
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: name, UTI: 'public.comma-separated-values-text' });
}
