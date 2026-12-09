const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxPhotoBytes = 256 * 1024;

export async function compressInventoryPhoto(file) {
  if (!imageTypes.includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose a JPEG, PNG or WebP file up to 5 MB.');
  }

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This image could not be opened.');
  });
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    for (const [maxEdge, quality] of [[1200, .8], [960, .72], [720, .65], [540, .6]]) {
      const ratio = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const photo = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
      if (photo?.type === 'image/webp' && photo.size <= maxPhotoBytes) return photo;
    }
    throw new Error('This image could not be compressed to 256 KB.');
  } finally {
    bitmap.close();
  }
}
