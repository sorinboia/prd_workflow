const http = require('http');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const DATA_FILE = path.join(__dirname, 'data', 'items.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY_BYTES = 16 * 1024;
const ALLOWED_STATUSES = new Set(['planned', 'active', 'done']);
const ALLOWED_PRIORITIES = new Set(['low', 'medium', 'high']);
const DEFAULT_PRIORITY = 'medium';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function normalizePath(req) {
  try {
    const origin = `http://${req.headers.host || 'localhost'}`;
    const parsed = new URL(req.url, origin);
    const raw = parsed.pathname.replace(/\/+/g, '/');
    const trimmed = raw.replace(/\/+$/, '');
    return trimmed === '' ? '/' : trimmed;
  } catch (err) {
    return '/';
  }
}

function isInsideBase(base, target) {
  const resolvedBase = path.resolve(base);
  const resolvedTarget = path.resolve(target);
  const relative = path.relative(resolvedBase, resolvedTarget);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function sendJSON(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8')
  });
  res.end(body);
}

function sendText(res, statusCode, message) {
  const body = message || http.STATUS_CODES[statusCode] || 'Error';
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8')
  });
  res.end(body);
}

function normalizePriority(value) {
  if (typeof value === 'string') {
    const candidate = value.trim().toLowerCase();
    if (ALLOWED_PRIORITIES.has(candidate)) {
      return candidate;
    }
  }
  return DEFAULT_PRIORITY;
}

function normalizeTags(value) {
  if (Array.isArray(value)) {
    const processed = value
      .map((tag) => (typeof tag === 'string' ? tag.trim() : ''))
      .filter(Boolean);
    return Array.from(new Set(processed));
  }
  if (typeof value === 'string') {
    const processed = value
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
    return Array.from(new Set(processed));
  }
  return [];
}

function normalizeItem(item = {}) {
  const normalized = { ...item };
  normalized.priority = normalizePriority(normalized.priority);
  normalized.tags = normalizeTags(normalized.tags);
  return normalized;
}

async function ensureDataFile() {
  await fs.promises.mkdir(path.dirname(DATA_FILE), { recursive: true });
  try {
    await fs.promises.access(DATA_FILE);
  } catch (err) {
    if (err.code === 'ENOENT') {
      await fs.promises.writeFile(DATA_FILE, '[]\n', 'utf8');
    } else {
      throw err;
    }
  }
}

async function readItems() {
  await ensureDataFile();
  const raw = await fs.promises.readFile(DATA_FILE, 'utf8');
  if (!raw.trim()) {
    return [];
  }
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed.map(normalizeItem) : [];
}

async function persistItems(items) {
  await fs.promises.mkdir(path.dirname(DATA_FILE), { recursive: true });
  const normalized = items.map(normalizeItem);
  await fs.promises.writeFile(DATA_FILE, JSON.stringify(normalized, null, 2) + '\n', 'utf8');
}

function collectRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let received = 0;
    const onError = (err) => reject(err);
    req.once('error', onError);
    req.on('data', (chunk) => {
      received += chunk.length;
      if (received > MAX_BODY_BYTES) {
        req.removeListener('error', onError);
        req.destroy();
        const overflow = new Error('Payload too large');
        overflow.code = 'PAYLOAD_TOO_LARGE';
        reject(overflow);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      req.removeListener('error', onError);
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
  });
}

async function handleGetItems(res) {
  const items = await readItems();
  sendJSON(res, 200, items);
}

async function handlePostItems(req, res) {
  if (!req.headers['content-type'] || !req.headers['content-type'].includes('application/json')) {
    sendText(res, 415, 'Content-Type must be application/json');
    return;
  }
  let payload;
  try {
    const body = await collectRequestBody(req);
    payload = JSON.parse(body);
  } catch (err) {
    if (err && err.code === 'PAYLOAD_TOO_LARGE') {
      sendText(res, 413, err.message);
      return;
    }
    sendText(res, 400, 'Invalid JSON payload');
    return;
  }
  if (!payload || typeof payload !== 'object') {
    sendText(res, 400, 'Payload must be an object');
    return;
  }
  const title = payload.title && payload.title.toString().trim();
  const summary = payload.summary && payload.summary.toString().trim();
  const status = payload.status && payload.status.toString().trim().toLowerCase();
  const priority = normalizePriority(payload.priority);
  const tags = normalizeTags(payload.tags);
  if (!title) {
    sendText(res, 400, 'Title is required');
    return;
  }
  if (!summary) {
    sendText(res, 400, 'Summary is required');
    return;
  }
  if (!status || !ALLOWED_STATUSES.has(status)) {
    sendText(res, 400, 'Status must be one of planned, active, or done');
    return;
  }
  const items = await readItems();
  const newItem = {
    id: randomUUID(),
    title,
    summary,
    status,
    priority,
    tags,
    createdAt: new Date().toISOString()
  };
  items.push(newItem);
  await persistItems(items);
  sendJSON(res, 201, newItem);
}

async function serveStatic(req, res, pathname) {
  const targetPath = pathname === '/' ? path.join(PUBLIC_DIR, 'index.html') : path.join(PUBLIC_DIR, pathname);
  const resolvedPath = path.resolve(targetPath);
  if (!isInsideBase(PUBLIC_DIR, resolvedPath)) {
    sendText(res, 403, 'Forbidden');
    return;
  }
  let stats;
  try {
    stats = await fs.promises.stat(resolvedPath);
  } catch (err) {
    sendText(res, 404, 'Not found');
    return;
  }
  if (!stats.isFile()) {
    sendText(res, 404, 'Not found');
    return;
  }
  const ext = path.extname(resolvedPath).toLowerCase();
  const mimeType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mimeType,
    'Content-Length': stats.size,
    'Cache-Control': 'no-cache'
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(resolvedPath);
  stream.on('error', (err) => {
    console.error('Static asset stream failed', err);
    if (!res.headersSent) {
      sendText(res, 500, 'Failed to stream asset');
      return;
    }
    res.destroy(err);
  });
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  const pathname = normalizePath(req);
  try {
    if (pathname === '/api/items') {
      if (req.method === 'GET') {
        await handleGetItems(res);
        return;
      }
      if (req.method === 'POST') {
        await handlePostItems(req, res);
        return;
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { Allow: 'GET,POST,OPTIONS' });
        res.end();
        return;
      }
      res.setHeader('Allow', 'GET,POST,OPTIONS');
      sendText(res, 405, 'Method Not Allowed');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      sendText(res, 405, 'Method Not Allowed');
      return;
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { Allow: 'GET,HEAD,OPTIONS' });
      res.end();
      return;
    }
    await serveStatic(req, res, pathname);
  } catch (err) {
    console.error('Server error', err);
    if (!res.headersSent) {
      sendText(res, 500, 'Internal server error');
    }
  }
});

server.listen(PORT, () => {
  console.log(`Roadmap Lab server listening on http://localhost:${PORT}`);
});
