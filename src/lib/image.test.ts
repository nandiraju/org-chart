import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fileToAvatar, MAX_UPLOAD_BYTES } from './image';

const png = (size = 10) => new File([new Uint8Array(size)], 'me.png', { type: 'image/png' });
const context = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '', imageSmoothingQuality: '' };
let natural = { width: 400, height: 200 };
let loads = true;

beforeEach(() => {
  natural = { width: 400, height: 200 };
  loads = true;
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal(
    'Image',
    class {
      onload?: () => void;
      onerror?: () => void;
      naturalWidth = natural.width;
      naturalHeight = natural.height;
      set src(_: string) {
        queueMicrotask(() => (loads ? this.onload?.() : this.onerror?.()));
      }
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,abc');
});

describe('fileToAvatar', () => {
  it('centre-crops to a square no larger than 128px and frees the blob URL', async () => {
    await expect(fileToAvatar(png())).resolves.toBe('data:image/jpeg;base64,abc');
    expect(context.drawImage).toHaveBeenCalledWith(expect.anything(), 100, 0, 200, 200, 0, 0, 128, 128);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });

  it('never enlarges a small picture', async () => {
    natural = { width: 50, height: 60 };
    await fileToAvatar(png());
    expect(context.drawImage).toHaveBeenLastCalledWith(expect.anything(), 0, 5, 50, 50, 0, 0, 50, 50);
  });

  it('rejects non-images, huge files and unreadable pictures', async () => {
    await expect(fileToAvatar(new File(['x'], 'a.txt', { type: 'text/plain' }))).rejects.toThrow(/image file/);
    await expect(fileToAvatar(png(MAX_UPLOAD_BYTES + 1))).rejects.toThrow(/10 MB/);
    loads = false;
    await expect(fileToAvatar(png())).rejects.toThrow(/could not be read/);
    loads = true;
    natural = { width: 0, height: 0 };
    await expect(fileToAvatar(png())).rejects.toThrow(/could not be read/);
  });
});
