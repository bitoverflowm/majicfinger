import { GridFSBucket } from "mongodb";
import mongoose from "mongoose";
import dbConnect from "@/lib/dbConnect";
import {
  GetObjectCommand,
  PutObjectCommand,
  getS3Client,
} from "@/lib/awsClients";

const GRIDFS_BUCKET = "jarvisDataBlobs";

function s3Configured() {
  return Boolean(
    String(process.env.S3_BUCKET_NAME || "").trim() &&
      String(process.env.AWS_ACCESS_KEY_ID || "").trim() &&
      String(process.env.AWS_SECRET_ACCESS_KEY || "").trim(),
  );
}

async function gridBucket() {
  await dbConnect();
  if (!mongoose.connection.db) throw new Error("Mongo connection is required for durable dataset blobs.");
  return new GridFSBucket(mongoose.connection.db, { bucketName: GRIDFS_BUCKET });
}

async function readStream(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export function blobBackend() {
  return s3Configured() ? "s3" : "gridfs";
}

export async function putBlob(key, body, contentType = "application/json") {
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(String(body), "utf8");
  if (s3Configured()) {
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET_NAME,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      }),
    );
    return { backend: "s3", key };
  }

  const bucket = await gridBucket();
  await new Promise((resolve, reject) => {
    const upload = bucket.openUploadStream(key, { contentType, metadata: { key } });
    upload.on("error", reject);
    upload.on("finish", resolve);
    upload.end(buffer);
  });
  return { backend: "gridfs", key };
}

export async function getBlob(storage) {
  if (!storage?.key) return null;
  if (storage.backend === "s3") {
    const response = await getS3Client().send(
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET_NAME,
        Key: storage.key,
      }),
    );
    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes).toString("utf8");
  }

  const bucket = await gridBucket();
  const files = await bucket.find({ filename: storage.key }).toArray();
  if (!files.length) return null;
  return (await readStream(bucket.openDownloadStream(files[files.length - 1]._id))).toString("utf8");
}

export async function deleteBlob(storage) {
  if (!storage?.key) return;
  if (storage.backend === "s3") return;
  const bucket = await gridBucket();
  const files = await bucket.find({ filename: storage.key }).toArray();
  for (const file of files) {
    try {
      await bucket.delete(file._id);
    } catch (err) {
      if (!/File not found/i.test(String(err?.message || err))) throw err;
    }
  }
}

export async function clearJarvisBlobs() {
  if (s3Configured()) return;
  await dbConnect();
  if (!mongoose.connection.db) return;
  const bucket = await gridBucket();
  const files = await bucket.find({}).toArray();
  for (const file of files) {
    await bucket.delete(file._id);
  }
}
