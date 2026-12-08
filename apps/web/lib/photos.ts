import { MAX_PHOTO_BYTES, PHOTO_MIME_TYPES } from '@repair/core';

// the same size the mobile app sends (apps/mobile/lib/photos.ts): a few hundred KB, sharp enough to see the fault
const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.7;
const photoTypes: readonly string[] = PHOTO_MIME_TYPES;

// phone cameras give 3-12 MB photos; anything the browser cannot decode is returned as it is, for the form's own check to refuse
export async function shrinkPhoto(file: File): Promise<File> {
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return file;
  }
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(image.width, image.height));
    if (scale === 1 && file.size <= MAX_PHOTO_BYTES && photoTypes.includes(file.type)) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext('2d');
    if (!context) return file;
    // JPEG has no transparency, so a transparent PNG would turn black
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', JPEG_QUALITY));
    if (!blob) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' });
  } finally {
    image.close();
  }
}

export const shrinkPhotos = (files: File[]) => Promise.all(files.map(shrinkPhoto));
