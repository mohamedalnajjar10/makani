import {CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
import {ServiceUnavailableException} from '@nestjs/common';

export const sizes = {thumb: 400, md: 960, lg: 1600};
export const uploads = process.env.PROPERTY_UPLOAD_BUCKET || 'uploads-private';
export const processed = process.env.PROPERTY_PROCESSED_BUCKET || 'processed-private';
export const storage = new S3Client({
  region: process.env.PROPERTY_S3_REGION || 'us-east-1',
  endpoint: process.env.PROPERTY_S3_ENDPOINT || (process.env.NODE_ENV === 'production' ? undefined : 'http://127.0.0.1:19000'),
  forcePathStyle: true,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  credentials: process.env.PROPERTY_S3_ACCESS_KEY && process.env.PROPERTY_S3_SECRET_KEY
    ? {accessKeyId: process.env.PROPERTY_S3_ACCESS_KEY, secretAccessKey: process.env.PROPERTY_S3_SECRET_KEY}
    : process.env.NODE_ENV === 'production' ? undefined : {accessKeyId: 'minioadmin', secretAccessKey: 'minioadmin'},
});

/** @param {string} id @param {number} bytes @param {string} mime */
export function signUpload(id,bytes,mime) {
  return getSignedUrl(storage,new PutObjectCommand({
    Bucket: uploads, Key: id, ContentType: mime, ContentLength: bytes,
  }),{expiresIn: 300, signableHeaders: new Set(['content-type','content-length'])});
}

const S3_TIMEOUT_MS = 15000;
const s3Options = () => ({abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS)});

/** @param {string} id */
export function headUpload(id) {
  return storage.send(new HeadObjectCommand({Bucket:uploads,Key:id}), s3Options());
}

/** @param {string} id */
export function fetchUpload(id) {
  return storage.send(new GetObjectCommand({Bucket:uploads,Key:id}), s3Options());
}

/** @param {string} id @param {keyof sizes} size */
export function readVariant(id,size) {
  return storage.send(new GetObjectCommand({Bucket:processed,Key:id+'/'+size+'.webp'}), s3Options());
}

/** @param {string} id */
export function signPreview(id) {
  return getSignedUrl(storage,new GetObjectCommand({Bucket:processed,Key:id+'/md.webp'}),{expiresIn:300});
}

/** @param {string} id @param {keyof sizes} size @param {Buffer} body */
export function writeVariant(id,size,body) {
  return storage.send(new PutObjectCommand({Bucket:processed,Key:id+'/'+size+'.webp',Body:body,ContentType:'image/webp',CacheControl:'private, no-store'}), s3Options());
}

/** @param {string} id */
export function deleteUpload(id) {
  return storage.send(new DeleteObjectCommand({Bucket:uploads,Key:id}), s3Options());
}

/** @param {string} id */
export function deleteVariants(id) {
  return Promise.all(Object.keys(sizes).map(size => storage.send(new DeleteObjectCommand({
    Bucket:processed,Key:id+'/'+size+'.webp',
  }), s3Options())));
}

export async function createDevBuckets() {
  if (process.env.NODE_ENV === 'production') throw new ServiceUnavailableException();
  for (const Bucket of [uploads,processed]) {
    await storage.send(new CreateBucketCommand({Bucket})).catch(error => {
      if (error.name !== 'BucketAlreadyOwnedByYou') throw error;
    });
  }
}
