import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { shrinkPhoto } from './photos';

let drawn: { width: number; height: number } | null;

function photo(name: string, type: string, bytes: number) {
  return new File([new Uint8Array(bytes)], name, { type });
}

function decodesAs(width: number, height: number) {
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width, height, close: vi.fn() })));
}

beforeEach(() => {
  drawn = null;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const canvas = this;
    return { fillRect: vi.fn(), drawImage: () => (drawn = { width: canvas.width, height: canvas.height }) } as never;
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob([new Uint8Array(300_000)])));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a large camera photo becomes a JPEG whose long side is 1600 px', async () => {
  decodesAs(4000, 3000);
  const out = await shrinkPhoto(photo('IMG_0001.JPG', 'image/jpeg', 8 * 1024 * 1024));
  expect(drawn).toEqual({ width: 1600, height: 1200 });
  expect(out.type).toBe('image/jpeg');
  expect(out.name).toBe('IMG_0001.jpg');
  expect(out.size).toBe(300_000);
});

test('a portrait photo keeps its shape', async () => {
  decodesAs(3000, 4000);
  await shrinkPhoto(photo('a.jpg', 'image/jpeg', 6 * 1024 * 1024));
  expect(drawn).toEqual({ width: 1200, height: 1600 });
});

test('a small photo of an accepted type is sent as it is', async () => {
  decodesAs(1200, 800);
  const file = photo('screen.png', 'image/png', 400_000);
  expect(await shrinkPhoto(file)).toBe(file);
  expect(drawn).toBeNull();
});

test('a small photo over the byte limit is still re-encoded', async () => {
  decodesAs(1500, 1000);
  const out = await shrinkPhoto(photo('huge.png', 'image/png', 6 * 1024 * 1024));
  expect(drawn).toEqual({ width: 1500, height: 1000 });
  expect(out.type).toBe('image/jpeg');
});

test('a file the browser cannot decode is returned unchanged', async () => {
  vi.stubGlobal('createImageBitmap', vi.fn(async () => Promise.reject(new Error('bad image'))));
  const file = photo('broken.jpg', 'image/jpeg', 6 * 1024 * 1024);
  expect(await shrinkPhoto(file)).toBe(file);
});
