require('dotenv').config();
const { Worker } = require('bullmq');
const Redis = require('ioredis');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');

const redisUrl = process.env.REDIS_URL || 'redis://redis:6379';
const url = new URL(redisUrl);
const connection = { host: url.hostname, port: parseInt(url.port) || 6379 };

const redis = new Redis(redisUrl);

const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT || 'http://floci:4566',
  region: process.env.AWS_REGION || 'us-east-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'test',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test',
  },
  forcePathStyle: true,
});

const S3_BUCKET = process.env.S3_BUCKET || 'somaj-media';

async function uploadToS3(postId) {
  const key = `posts/${postId}/media.txt`;
  await s3.send(new PutObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
    Body: `Processed media for post ${postId}`,
    ContentType: 'text/plain',
  }));
  return `${process.env.S3_ENDPOINT}/${S3_BUCKET}/${key}`;
}

async function updateFeeds(postId) {
  const score = Date.now();
  const viralityScore = Math.floor(Math.random() * 1000);
  const pipeline = redis.pipeline();
  pipeline.zadd('feed:global', score, String(postId));
  pipeline.zadd('feed:timeline:user-1', score, String(postId));
  pipeline.zadd('feed:feels', viralityScore, String(postId));
  // keep feed size capped at 500
  pipeline.zremrangebyrank('feed:global', 0, -501);
  pipeline.zremrangebyrank('feed:timeline:user-1', 0, -501);
  pipeline.zremrangebyrank('feed:feels', 0, -501);
  await pipeline.exec();
}

const worker = new Worker(
  'media-processing',
  async (job) => {
    const postId = job.data.postId ?? job.data.id ?? 'unknown';
    console.log(`Processing post ID: ${postId}`);

    const approved = Math.random() >= 0.5;
    console.log(`Moderation: ${approved ? 'approved' : 'rejected'}`);

    if (approved) {
      const mediaUrl = await uploadToS3(postId);
      console.log(`Media uploaded to S3: ${mediaUrl}`);
      await updateFeeds(postId);
      console.log(`Feeds updated for post: ${postId}`);
    }

    return { postId, moderated: approved };
  },
  { connection }
);

worker.on('completed', (job) => console.log(`Job completed: ${job.id}`));
worker.on('failed', (job, err) => console.error(`Job failed: ${job?.id}`, err?.message || err));

console.log('Worker listening on queue: media-processing');
