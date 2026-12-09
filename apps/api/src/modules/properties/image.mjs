import sharp from 'sharp';
import {encode} from 'blurhash';
import {sizes} from './storage.mjs';

const formats = {'image/jpeg':'jpeg','image/png':'png','image/webp':'webp','image/heic':'heif'};
const watermark = Buffer.from('<svg width="140" height="40"><rect width="140" height="40" rx="8" fill="#111" opacity=".55"/><text x="70" y="27" fill="white" text-anchor="middle" font-family="sans-serif" font-size="20">Makani</text></svg>');

/** @param {Buffer} bytes @param {keyof formats} mime */
export async function processPhoto(bytes,mime) {
  const input = sharp(bytes,{limitInputPixels: 36_000_000, failOn:'truncated'});
  const metadata = await input.metadata();
  if (metadata.format !== formats[mime] || (metadata.pages ?? 1) > 1) throw new Error('Unsupported image');
  const base = input.rotate().flatten({background:'#ffffff'});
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
