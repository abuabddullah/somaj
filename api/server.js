require('dotenv').config();
const express = require('express');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const { Queue } = require('bullmq');
const Redis = require('ioredis');
const { writePool, readPool, initDb } = require('./db');

const app = express();
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET;
const ML_SIDECAR_URL = process.env.ML_SIDECAR_URL || 'http://ml-sidecar:5000';
const redisUrl = process.env.REDIS_URL || 'redis://redis:6379';

const url = new URL(redisUrl);
const connection = { host: url.hostname, port: parseInt(url.port) || 6379 };

const postQueue = new Queue('media-processing', { connection });
const redis = new Redis(redisUrl);

const FEED_SIZE = 50;

app.post('/auth/login', (req, res) => {
  const token = jwt.sign({ sub: 'user-1' }, JWT_SECRET, { expiresIn: '1h' });
  res.json({ token });
});

app.post('/posts', async (req, res) => {
  const { content } = req.body;
  if (!content || typeof content !== 'string') {
    return res.status(400).json({ error: 'content is required' });
  }
  try {
    const moderationResponse = await axios.post(`${ML_SIDECAR_URL}/moderate`, { text: content });
    if (moderationResponse.data.status === 'flagged') {
      return res.status(400).json({ error: 'Content flagged by moderation' });
    }
    const result = await writePool.query(
      'INSERT INTO posts (content, status) VALUES ($1, $2) RETURNING id, content, status, created_at',
      [content, 'PENDING']
    );
    const post = result.rows[0];
    await postQueue.add('post:created', { postId: post.id, content: post.content });
    res.status(201).json(post);
  } catch (error) {
    console.error('Error saving post:', error.message || error);
    res.status(500).json({ error: 'Unable to save post' });
  }
});

app.get('/posts', async (req, res) => {
  try {
    const result = await readPool.query(
      'SELECT id, content, status, created_at FROM posts ORDER BY created_at DESC'
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching posts:', error.message || error);
    res.status(500).json({ error: 'Unable to fetch posts' });
  }
});

// Tier 1 — Global Feed (globally ranked, precomputed)
app.get('/feed/global', async (req, res) => {
  try {
    const postIds = await redis.zrevrange('feed:global', 0, FEED_SIZE - 1);
    const posts = await hydratePosts(postIds);
    res.json(posts);
  } catch (error) {
    console.error('Error fetching global feed:', error.message || error);
    res.status(500).json({ error: 'Unable to fetch global feed' });
  }
});

// Tier 2 — Timeline Feed (personalized per user)
app.get('/feed/timeline', async (req, res) => {
  try {
    const userId = 'user-1';
    const postIds = await redis.zrevrange(`feed:timeline:${userId}`, 0, FEED_SIZE - 1);
    const posts = await hydratePosts(postIds);
    res.json(posts);
  } catch (error) {
    console.error('Error fetching timeline feed:', error.message || error);
    res.status(500).json({ error: 'Unable to fetch timeline feed' });
  }
});

// Tier 3 — Feels Feed (video discovery, virality weighted)
app.get('/feed/feels', async (req, res) => {
  try {
    const postIds = await redis.zrevrange('feed:feels', 0, FEED_SIZE - 1);
    const posts = await hydratePosts(postIds);
    res.json(posts);
  } catch (error) {
    console.error('Error fetching feels feed:', error.message || error);
    res.status(500).json({ error: 'Unable to fetch feels feed' });
  }
});

async function hydratePosts(postIds) {
  if (!postIds.length) return [];
  const result = await readPool.query(
    'SELECT id, content, status, created_at FROM posts WHERE id = ANY($1::int[])',
    [postIds.map(Number)]
  );
  const map = Object.fromEntries(result.rows.map(p => [p.id, p]));
  return postIds.map(id => map[Number(id)]).filter(Boolean);
}

const port = process.env.PORT || 3000;
const skipInit = process.env.SKIP_DB_INIT === 'true';

(skipInit ? Promise.resolve() : initDb())
  .then(() => {
    app.listen(port, () => console.log(`API server running on port ${port}`));
  })
  .catch((error) => {
    console.error('Failed to initialize database:', error.message || error);
    process.exit(1);
  });
