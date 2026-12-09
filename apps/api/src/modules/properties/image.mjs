import sharp from 'sharp';
import {encode} from 'blurhash';
import {sizes} from './storage.mjs';

const formats = {'image/jpeg':'jpeg','image/png':'png','image/webp':'webp','image/heic':'heif'};
const maxPixels = 36_000_000;
const watermark = Buffer.from('<svg width="140" height="40"><rect width="140" height="40" rx="8" fill="#111" opacity=".55"/><text x="70" y="27" fill="white" text-anchor="middle" font-family="sans-serif" font-size="20">Makani</text></svg>');

/** @param {Buffer} bytes @param {keyof formats} mime */
export async function processPhoto(bytes,mime) {
  const input = sharp(bytes,{limitInputPixels:maxPixels,failOn:'truncated'});
  const metadata = await input.metadata();
  if (metadata.format !== formats[mime] || (metadata.pages ?? 1) > 1 ||
      metadata.width * metadata.height > maxPixels) throw new Error('Unsupported image');
  const pixels = mime === 'image/heic' ? await decodeHeic(bytes,metadata.compression) : input;
  const base = pixels.rotate().flatten({background:'#ffffff'});
  const sample = await base.clone().resize(32,32,{fit:'fill'}).ensureAlpha().raw().toBuffer();
  const grayscale = await base.clone().resize(32,32,{fit:'fill'}).greyscale().raw().toBuffer();
  const phash = fingerprint(grayscale);
  const blurhash = encode(new Uint8ClampedArray(sample),32,32,4,3);
  const variants = await Promise.all(Object.entries(sizes).map(async ([size,width]) => {
    const resized = await base.clone().resize({width,height:width,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer({resolveWithObject:true});
    if (size !== 'lg' || resized.info.width < 160 || resized.info.height < 60) return {size,bytes:resized.data};
    const marked = await sharp(resized.data).composite([{input:watermark,gravity:'southeast'}]).webp({quality:82}).toBuffer();
    return {size,bytes:marked};
  }));
  return {phash,blurhash,variants};
}

/** @param {Buffer} bytes @param {string | undefined} compression */
async function decodeHeic(bytes,compression) {
  if (compression !== 'hevc') throw new Error('Expected HEVC image');
  // Prebuilt Sharp binaries may support AVIF but omit the HEVC decoder.
  const {default:decode} = await import('heic-decode');
  const images = await decode.all({buffer:bytes});
  try {
    const [image] = images;
    if (images.length !== 1 || image.width <= 0 || image.height <= 0 || image.width * image.height > maxPixels) {
      throw new Error('Invalid HEIC dimensions');
    }
    const {data,width,height} = await image.decode();
    if (width !== image.width || height !== image.height || data.byteLength !== width * height * 4) {
      throw new Error('Invalid HEIC pixels');
    }
    return sharp(Buffer.from(data.buffer,data.byteOffset,data.byteLength),{raw:{width,height,channels:4}});
  } finally {
    images.dispose();
  }
}

/** @param {Buffer} pixels */
function fingerprint(pixels) {
  const frequencies = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let sum = 0;
      for (let i = 0; i < pixels.length; i++) {
        sum += pixels[i] * Math.cos((Math.PI / 64) * (2 * (i % 32) + 1) * x) *
          Math.cos((Math.PI / 64) * (2 * Math.floor(i / 32) + 1) * y);
      }
      frequencies.push(sum);
    }
  }
  const sorted = frequencies.slice(1).sort((a,b) => a-b);
  const median = sorted[31];
  return frequencies.reduce((bits,value,index) => (bits << 1n) | (index && value > median ? 1n : 0n),0n)
    .toString(16).padStart(16,'0');
}
