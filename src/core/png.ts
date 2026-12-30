import type { Drawing } from './svg';

const LARGEST_SIDE = 8000;
const LARGEST_AREA = 40_000_000;

/** Paints an SVG drawing at three times its size, less when it is huge. Null when the browser cannot. */
export async function toPng(drawing: Drawing): Promise<Blob | null> {
  const { svg, width, height } = drawing;
  const scale = Math.min(3, LARGEST_SIDE / width, LARGEST_SIDE / height, Math.sqrt(LARGEST_AREA / (width * height)));
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const pen = canvas.getContext('2d');
    if (!pen) return null;
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((done) => {
      canvas.toBlob(done, 'image/png');
    });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
