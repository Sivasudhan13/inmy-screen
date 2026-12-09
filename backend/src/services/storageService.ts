import fs from 'fs';
import path from 'path';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { env } from '../config/env';

let s3Client: S3Client | null = null;

function getS3Client(): S3Client | null {
  if (!env.awsAccessKeyId || !env.awsSecretAccessKey || !env.awsEndpointUrlS3) {
    return null;
  }
  if (!s3Client) {
    s3Client = new S3Client({
      region: env.awsRegion || 'auto',
      endpoint: env.awsEndpointUrlS3,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.awsAccessKeyId,
        secretAccessKey: env.awsSecretAccessKey,
      },
    });
  }
  return s3Client;
}

async function uploadToFolder(
  folder: 'products' | 'ad-videos',
  filename: string,
  buffer: Buffer,
  mimetype: string
): Promise<{ url: string; storage: 's3' | 'local'; filename: string }> {
  const key = `${folder}/${filename}`;
  const client = getS3Client();

  if (client && env.nodeEnv !== 'test') {
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: env.s3Bucket,
          Key: key,
          Body: buffer,
          ContentType: mimetype,
        })
      );
      return { url: `/uploads/${key}`, storage: 's3', filename };
    } catch (err) {
      console.warn(`[Storage] S3 upload (${folder}) failed, falling back to local disk:`, (err as Error).message);
    }
  }

  const uploadDir = path.resolve(process.cwd(), 'uploads', folder);
  fs.mkdirSync(uploadDir, { recursive: true });
  fs.writeFileSync(path.join(uploadDir, filename), buffer);
  return { url: `/uploads/${key}`, storage: 'local', filename };
}

async function fetchFromS3Folder(
  folder: 'products' | 'ad-videos',
  filename: string,
  defaultContentType: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  const client = getS3Client();
  if (!client) return null;
  try {
    const out = await client.send(
      new GetObjectCommand({
        Bucket: env.s3Bucket,
        Key: `${folder}/${filename}`,
      })
    );
    if (!out.Body) return null;
    const bytes = await out.Body.transformToByteArray();
    return {
      buffer: Buffer.from(bytes),
      contentType: out.ContentType || defaultContentType,
    };
  } catch {
    return null;
  }
}

export async function uploadProductImageFile(file: {
  originalname?: string;
  mimetype: string;
  buffer: Buffer;
}): Promise<{ imageUrl: string; storage: 's3' | 'local'; filename: string }> {
  const ext = path.extname(file.originalname || '.png').toLowerCase() || '.png';
  const filename = `prod_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
  const res = await uploadToFolder('products', filename, file.buffer, file.mimetype);
  return { imageUrl: res.url, storage: res.storage, filename: res.filename };
}

export async function fetchProductImageFromS3(
  filename: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  return fetchFromS3Folder('products', filename, 'image/png');
}

function slugPart(val?: string, fallback = 'item'): string {
  const cleaned = (val || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return cleaned || fallback;
}

export async function uploadAdVideoFile(file: {
  originalname?: string;
  mimetype: string;
  buffer: Buffer;
  businessName?: string;
  theatreName?: string;
}): Promise<{ videoUrl: string; storage: 's3' | 'local'; filename: string }> {
  const ext = path.extname(file.originalname || '.mp4').toLowerCase() || '.mp4';
  const biz = slugPart(file.businessName, 'business');
  const theatre = slugPart(file.theatreName, 'theatre');
  const filename = `${biz}_${theatre}_${Date.now()}.video${ext}`;
  const res = await uploadToFolder('ad-videos', filename, file.buffer, file.mimetype || 'video/mp4');
  return { videoUrl: res.url, storage: res.storage, filename: res.filename };
}

export async function fetchAdVideoFromS3(
  filename: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  return fetchFromS3Folder('ad-videos', filename, 'video/mp4');
}
