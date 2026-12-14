import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

import { tr } from './i18n';

export const MAX_PHOTOS = 7;

/** Longest side 1000 px, JPEG quality 0.7: a few hundred KB, sharp enough to tell boxes apart. */
async function compress(uri: string, w: number, h: number) {
  const ctx = ImageManipulator.manipulate(uri);
  if (Math.max(w, h) > 1000) ctx.resize(w >= h ? { width: 1000, height: null } : { width: null, height: 1000 });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  return out.uri;
}

/** Up to `max` photos: one from the camera, or several from the gallery. Compressed local URIs. */
export async function pickPhotos(source: 'camera' | 'gallery', max: number): Promise<string[]> {
  if (max < 1) return [];
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsMultipleSelection: source === 'gallery' && max > 1, selectionLimit: max };
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(tr('needPermission'));
      return [];
    }
  }
  const r = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (r.canceled) return [];
  return Promise.all(r.assets.slice(0, max).map((a) => compress(a.uri, a.width, a.height)));
}
