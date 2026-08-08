import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// ── Storage backend detection ─────────────────────────────────────────────────
//
// Two modes:
//
// 1. Oracle PAR (Pre-Authenticated Request) — simplest, no API keys needed.
//    Set OCI_PAR_URL to the PAR base URL from Oracle Console.
//    Uploads/downloads go directly to the PAR endpoint.
//    Presigned URLs are just PAR_URL + object key (Oracle handles auth).
//
// 2. S3-compatible (AWS S3, Cloudflare R2, MinIO, Oracle S3-compat API).
//    Set S3_ENDPOINT, S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY.
//
// Oracle S3-compat endpoint format:
//   https://<namespace>.compat.objectstorage.<region>.oraclecloud.com
//   e.g. https://axracy9ch9re.compat.objectstorage.af-casablanca-1.oraclecloud.com
// ─────────────────────────────────────────────────────────────────────────────

const PAR_URL = process.env["OCI_PAR_URL"]; // e.g. https://objectstorage.../p/.../o/
const BUCKET  = process.env["S3_BUCKET"] ?? "opseron-files";

// S3 client — used when PAR_URL is not set
export const s3 = new S3Client({
  endpoint: process.env["S3_ENDPOINT"],
  region:   process.env["S3_REGION"] ?? "auto",
  credentials: {
    accessKeyId:     process.env["S3_ACCESS_KEY_ID"] ?? "",
    secretAccessKey: process.env["S3_SECRET_ACCESS_KEY"] ?? "",
  },
  forcePathStyle: true,
  // Oracle S3-compat doesn't support CRC32 checksums added by SDK v3.600+.
  // The SDK's public types only allow WHEN_SUPPORTED/WHEN_REQUIRED, but the
  // runtime accepts "NONE" — cast the literal through unknown.
  requestChecksumCalculation: "NONE" as unknown as "WHEN_SUPPORTED",
  responseChecksumValidation: "NONE" as unknown as "WHEN_SUPPORTED",
});

/**
 * Upload a buffer directly to S3 (server-side, no presigned URL).
 * Used when presigned URL signing is incompatible with the storage backend.
 */
export async function putBuffer(key: string, buffer: Buffer, mimeType: string): Promise<void> {
  if (PAR_URL) {
    const url = `${PAR_URL.replace(/\/$/, "")}/${encodeURIComponent(key)}`;
    const res = await fetch(url, { method: "PUT", body: buffer, headers: { "Content-Type": mimeType } });
    if (!res.ok) throw new Error(`OCI PAR put failed: ${res.status}`);
    return;
  }
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: buffer, ContentType: mimeType }));
}

/**
 * Generate a presigned PUT URL valid for 15 minutes.
 * In PAR mode: returns PAR_URL + key (Oracle PAR handles auth).
 * In S3 mode:  returns a standard AWS-style presigned PUT URL.
 *
 * When `sizeBytes` is provided (S3 mode), the `content-length` header is
 * signed into the URL as an exact condition — any upload whose body size
 * differs from `sizeBytes` fails signature validation (ContentLength).
 */
export async function generatePresignedPutUrl(key: string, mimeType: string, sizeBytes?: number): Promise<string> {
  if (PAR_URL) {
    // Oracle PAR — just append the object key; Oracle authorises via the PAR token
    return `${PAR_URL.replace(/\/$/, "")}/${encodeURIComponent(key)}`;
  }
  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: mimeType,
    ...(sizeBytes !== undefined && { ContentLength: sizeBytes }),
  });
  return getSignedUrl(s3, command, { expiresIn: 15 * 60 });
}

/**
 * Generate a presigned GET URL valid for 60 minutes.
 * In PAR mode: returns PAR_URL + key.
 * In S3 mode:  returns a standard AWS-style presigned GET URL.
 */
export async function generatePresignedGetUrl(key: string): Promise<string> {
  if (PAR_URL) {
    return `${PAR_URL.replace(/\/$/, "")}/${encodeURIComponent(key)}`;
  }
  const command = new GetObjectCommand({ Bucket: BUCKET, Key: key });
  return getSignedUrl(s3, command, { expiresIn: 60 * 60 });
}

/**
 * Delete an object from storage.
 * In PAR mode: sends a DELETE request to the PAR endpoint.
 * In S3 mode:  uses the S3 DeleteObjectCommand.
 */
export async function deleteObject(key: string): Promise<void> {
  if (PAR_URL) {
    const url = `${PAR_URL.replace(/\/$/, "")}/${encodeURIComponent(key)}`;
    const res = await fetch(url, { method: "DELETE" });
    if (!res.ok && res.status !== 404) {
      throw new Error(`OCI PAR delete failed: ${res.status} ${res.statusText}`);
    }
    return;
  }
  await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}
