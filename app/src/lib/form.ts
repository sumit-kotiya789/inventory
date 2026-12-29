import { File } from 'expo-file-system';

/** Add a picked local photo to an upload form. The web build uses form.web.ts instead. */
export async function appendPhoto(form: FormData, uri: string) {
  form.append('photo', new File(uri) as unknown as Blob);
}
