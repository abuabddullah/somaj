require('dotenv').config();
const { Worker } = require('bullmq');

const redisUrl = process.env.REDIS_URL || 'redis://redis:6379';
const url = new URL(redisUrl);

const connection = {
  host: url.hostname,
  port: parseInt(url.port) || 6379,
};

const queueName = 'media-processing';

const worker = new Worker(
  queueName,
  async (job) => {
    const postId = job.data.postId ?? job.data.id ?? 'unknown';
    console.log(`Processing post ID: ${postId}`);
    const approved = Math.random() >= 0.5;
    console.log(`Moderation: ${approved ? 'approved' : 'rejected'}`);
    return { postId, moderated: approved };
  },
  { connection }
);

worker.on('completed', (job) => {
  console.log(`Job completed: ${job.id}`);
});

worker.on('failed', (job, err) => {
  console.error(`Job failed: ${job?.id}`, err?.message || err);
});

console.log(`Worker listening on queue: ${queueName}`);