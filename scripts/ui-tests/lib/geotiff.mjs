// A small GeoTIFF written by hand, so that the raster tests need no GDAL and no network.
import { zstdCompressSync } from 'node:zlib';

const SIZES = { 2: 1, 3: 2, 4: 4, 12: 8 }; // ASCII, SHORT, LONG, DOUBLE

/**
 * One band of `size` × `size` pixels over `bbox` [west, south, east, north], with one overview of
 * half the size. `value(column, row, size)` gives a pixel of either. With `rgb` a pixel is three
 * bytes and the file an image. With `zstd` the pixels are compressed.
 */
export function geotiff({ epsg, bbox, size, type, value, nodata, metadata, rgb = false, zstd = false }) {
  const geographic = epsg === 4326;
  const samples = rgb ? 3 : 1;
  const images = [size, size / 2].map((n, index) => {
    const pixels = type === 'float32' ? new Float32Array(n * n) : new Uint8Array(n * n * samples);
    for (let row = 0; row < n; row++) for (let column = 0; column < n; column++) pixels.set([value(column, row, n)].flat(), (row * n + column) * samples);
    const stored = zstd ? zstdCompressSync(Buffer.from(pixels.buffer)) : Buffer.from(pixels.buffer);
    const tags = [
      [254, 4, [index ? 1 : 0]], [256, 4, [n]], [257, 4, [n]],
      [258, 3, Array(samples).fill(pixels.BYTES_PER_ELEMENT * 8)], [259, 3, [zstd ? 50000 : 1]], [262, 3, [rgb ? 2 : 1]],
      [273, 4, null], [277, 3, [samples]], [278, 4, [n]], [279, 4, [stored.length]],
      [339, 3, Array(samples).fill(type === 'float32' ? 3 : 1)],
    ];
    if (!index) {
      tags.push(
        [33550, 12, [(bbox[2] - bbox[0]) / n, (bbox[3] - bbox[1]) / n, 0]],
        [33922, 12, [0, 0, 0, bbox[0], bbox[3], 0]],
        [34735, 3, [1, 1, 0, 3, 1024, 0, 1, geographic ? 2 : 1, 1025, 0, 1, 1, geographic ? 2048 : 3072, 0, 1, epsg]],
      );
      if (metadata) tags.push([42112, 2, metadata]);
    }
    if (nodata !== undefined) tags.push([42113, 2, String(nodata)]);
    return { tags, pixels: stored };
  });

  const parts = [Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0])];
  let at = 8;
  images.forEach(({ tags, pixels }, index) => {
    const directory = Buffer.alloc(2 + tags.length * 12 + 4);
    const extra = [];
    let extraAt = at + directory.length;
    directory.writeUInt16LE(tags.length, 0);
    const bytesOf = (kind, values) => {
      if (kind === 2) return Buffer.from(`${values}\0`, 'latin1');
      const bytes = Buffer.alloc(values.length * SIZES[kind]);
      values.forEach((v, i) => (kind === 3 ? bytes.writeUInt16LE(v, i * 2) : kind === 4 ? bytes.writeUInt32LE(v, i * 4) : bytes.writeDoubleLE(v, i * 8)));
      return bytes;
    };
    const outside = tags.reduce((sum, [, kind, values]) => {
      const length = values ? bytesOf(kind, values).length : 0;
      return sum + (length > 4 ? length + (length % 2) : 0);
    }, 0);
    const pixelsAt = extraAt + outside;
    tags.forEach(([tag, kind, given], i) => {
      const bytes = bytesOf(kind, given ?? [pixelsAt]);
      const entry = 2 + i * 12;
      directory.writeUInt16LE(tag, entry);
      directory.writeUInt16LE(kind, entry + 2);
      directory.writeUInt32LE(bytes.length / SIZES[kind], entry + 4);
      if (bytes.length <= 4) bytes.copy(directory, entry + 8);
      else {
        directory.writeUInt32LE(extraAt, entry + 8);
        const padded = bytes.length % 2 ? Buffer.concat([bytes, Buffer.alloc(1)]) : bytes;
        extra.push(padded);
        extraAt += padded.length;
      }
    });
    const padded = pixels.length % 2 ? Buffer.concat([pixels, Buffer.alloc(1)]) : pixels;
    at = pixelsAt + padded.length;
    directory.writeUInt32LE(index + 1 < images.length ? at : 0, directory.length - 4);
    parts.push(directory, ...extra, padded);
  });
  return Buffer.concat(parts);
}
