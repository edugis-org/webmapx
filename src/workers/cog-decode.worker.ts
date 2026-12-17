/** Decompresses the blocks of a COG for a geotiff.js `Pool`: what its own worker does, with ZSTD. */
import { getDecoder } from 'geotiff';
import '../map/cog/zstd';

self.addEventListener('message', async (event: MessageEvent<{ id: number; fileDirectory: Record<string, unknown>; buffer: ArrayBuffer }>) => {
    const { id, fileDirectory, buffer } = event.data;
    let decoded: ArrayBuffer | undefined;
    try {
        decoded = await (await getDecoder(fileDirectory)).decode(fileDirectory, buffer);
    } catch (error) {
        console.warn(`[webmapx] a block of a COG could not be read: ${(error as Error).message}`);
    }
    // The pool has no way to say that it failed; without an answer the read would wait for ever.
    (self as unknown as Worker).postMessage({ decoded, id }, decoded ? [decoded] : []);
});
