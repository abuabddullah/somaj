require('dotenv').config();
const express = require('express');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const { Queue } = require('bullmq');
const { pool, initDb } = require('./db');

const app = express();
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET;
const ML_SIDECAR_URL = process.env.ML_SIDECAR_URL || 'http://ml-sidecar:5000';
const redisUrl = process.env.REDIS_URL || 'redis://redis:6379';

const url = new URL(redisUrl);
const connection = {
  host: url.hostname,
  port: parseInt(url.port) || 6379,
};

const postQueue = new Queue('media-processing', { connection });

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
    const result = await pool.query(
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
    const result = await pool.query('SELECT id, content, status, created_at FROM posts ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching posts:', error.message || error);
    res.status(500).json({ error: 'Unable to fetch posts' });
  }
});

const port = process.env.PORT || 3000;
initDb()
  .then(() => {
    app.listen(port, () => {
      console.log(`API server running on port ${port}`);
    });
  })
  .catch((error) => {
    console.error('Failed to initialize database:', error.message || error);
    process.exit(1);
  });