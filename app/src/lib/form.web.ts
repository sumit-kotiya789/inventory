/** Add a picked local photo to an upload form (browser: the picked file is a blob URL). */
export async function appendPhoto(form: FormData, uri: string) {
  form.append('photo', await (await fetch(uri)).blob(), 'photo.jpg');
}
