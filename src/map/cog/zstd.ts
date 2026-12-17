/**
 * ZSTD in TIFF (compression 50000), which geotiff.js 2 does not read by itself. GDAL writes it
 * for large measured rasters, so a COG in a library of somebody else often has it.
 *
 * Registered per thread: in the decode workers, and on the main thread for where there are none.
 */
import { addDecoder, getDecoder } from 'geotiff';

const ZSTD = 50000;

addDecoder(ZSTD, async () => {
    const { decompress } = await import('fzstd');
    // geotiff.js does not export the class its decoders extend, which undoes the predictor.
    const Raw = (await getDecoder({ Compression: 1 })).constructor as new () => { decodeBlock(buffer: ArrayBuffer): ArrayBuffer };
    return class extends Raw {
        decodeBlock(buffer: ArrayBuffer): ArrayBuffer {
            const out = decompress(new Uint8Array(buffer));
            return (out.byteLength === out.buffer.byteLength ? out : out.slice()).buffer as ArrayBuffer;
        }
    } as never;
});
