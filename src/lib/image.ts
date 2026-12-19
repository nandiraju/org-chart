/** Twice the largest on-screen avatar, so it stays sharp on high-density screens and when zoomed in. */
export const AVATAR_SIZE = 128;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const UNREADABLE = 'That image could not be read. Try a JPG or PNG file.';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(UNREADABLE));
    img.src = src;
  });
}

/**
 * Turns an uploaded picture into a small, centre-cropped square JPEG data URL. Originals are megabytes
 * and localStorage holds only about 5 MB for every chart combined.
 */
export async function fileToAvatar(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file.');
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('Images must be smaller than 10 MB.');

  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(AVATAR_SIZE, side);
    const context = side ? canvas.getContext('2d') : null;
    if (!context) throw new Error(UNREADABLE);
    // JPEG has no transparency: without a backdrop, transparent pixels turn black.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}
