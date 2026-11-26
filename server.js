const http = require('http');
const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');
const url = require('url');

const PORT = parseInt(process.env.PORT || '3000', 10);
const DOCS_DIR = path.join(__dirname, 'documents');
const PUBLIC_DIR = path.join(__dirname, 'public');
const STATE_FILE = path.join(__dirname, '.state.json');

// Ensure documents directory exists
if (!fsSync.existsSync(DOCS_DIR)) {
  fsSync.mkdirSync(DOCS_DIR, { recursive: true });
}

async function getSavedState() {
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return { lastAccessedFile: null };
  }
}

async function saveState(data) {
  try {
    const current = await getSavedState();
    const updated = { ...current, ...data };
    await fs.writeFile(STATE_FILE, JSON.stringify(updated, null, 2), 'utf-8');
    return updated;
  } catch (e) {
    console.warn('Failed to save state:', e);
    return {};
  }
}

// MIME types for static assets
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

function sanitizeFilename(name) {
  if (!name) return 'untitled.md';
  // Strip path traversal characters and unsafe filesystem symbols
  let cleaned = name.replace(/[/\\?%*:|"<>]/g, '-').trim();
  cleaned = cleaned.replace(/\.\.+/g, '.');
  if (!cleaned.endsWith('.md') && !cleaned.endsWith('.txt')) {
    cleaned += '.md';
  }
  return cleaned || 'untitled.md';
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(data));
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: message });
}

async function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      // 10MB limit
      if (body.length > 10 * 1024 * 1024) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        if (!body) return resolve({});
        resolve(JSON.parse(body));
      } catch (err) {
        reject(new Error('Invalid JSON format'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathname = decodeURIComponent(parsedUrl.pathname);
  const method = req.method;

  // CORS headers
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }

  try {
    // API: List documents
    if (pathname === '/api/documents' && method === 'GET') {
      const files = await fs.readdir(DOCS_DIR, { withFileTypes: true });
      const documents = [];

      for (const file of files) {
        if (file.isFile() && (file.name.endsWith('.md') || file.name.endsWith('.txt'))) {
          const filePath = path.join(DOCS_DIR, file.name);
          try {
            const stat = await fs.stat(filePath);
            const content = await fs.readFile(filePath, 'utf-8');
            // Extract snippet or title from first non-empty line
            const firstLine = content.split('\n').map(l => l.trim()).find(l => l.length > 0) || '';
            const title = firstLine.replace(/^[#*-\s]+/, '').slice(0, 80) || file.name.replace(/\.(md|txt)$/, '');

            documents.push({
              filename: file.name,
              title: title,
              size: stat.size,
              updatedAt: stat.mtime.toISOString(),
              preview: content.slice(0, 150)
            });
          } catch (e) {
            // Ignore unreadable files
          }
        }
      }

      // Sort newest first
      documents.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      return sendJson(res, 200, { documents, folder: DOCS_DIR });
    }

    // API: Get single document
    if (pathname.startsWith('/api/documents/') && method === 'GET') {
      const rawName = pathname.slice('/api/documents/'.length);
      const safeName = sanitizeFilename(rawName);
      const filePath = path.join(DOCS_DIR, safeName);

      try {
        const content = await fs.readFile(filePath, 'utf-8');
        const stat = await fs.stat(filePath);
        return sendJson(res, 200, {
          filename: safeName,
          content,
          updatedAt: stat.mtime.toISOString(),
          size: stat.size
        });
      } catch (err) {
        if (err.code === 'ENOENT') {
          return sendError(res, 404, 'Document not found');
        }
        return sendError(res, 500, 'Failed to read document');
      }
    }

    // API: Create new document
    if (pathname === '/api/documents' && method === 'POST') {
      const data = await parseBody(req);
      let filename = sanitizeFilename(data.filename || (data.title ? `${data.title}.${data.format || 'md'}` : 'Untitled.md'));
      let filePath = path.join(DOCS_DIR, filename);

      // Avoid accidental overwrite on POST by finding unique suffix
      let counter = 1;
      const baseExt = path.extname(filename);
      const baseName = path.basename(filename, baseExt);
      while (fsSync.existsSync(filePath)) {
        filename = `${baseName}-${counter}${baseExt}`;
        filePath = path.join(DOCS_DIR, filename);
        counter++;
      }

      const content = typeof data.content === 'string' ? data.content : '';
      await fs.writeFile(filePath, content, 'utf-8');
      const stat = await fs.stat(filePath);

      return sendJson(res, 201, {
        success: true,
        filename,
        size: stat.size,
        updatedAt: stat.mtime.toISOString()
      });
    }

    // API: Rename document (atomic rename on disk)
    if (pathname.startsWith('/api/documents/') && pathname.endsWith('/rename') && method === 'POST') {
      const rawOldName = pathname.slice('/api/documents/'.length, pathname.length - '/rename'.length);
      const safeOldName = sanitizeFilename(rawOldName);
      const oldPath = path.join(DOCS_DIR, safeOldName);

      if (!fsSync.existsSync(oldPath)) {
        return sendError(res, 404, 'Original file not found');
      }

      const data = await parseBody(req);
      if (!data.newFilename) {
        return sendError(res, 400, 'New filename is required');
      }

      const safeNewName = sanitizeFilename(data.newFilename);
      const newPath = path.join(DOCS_DIR, safeNewName);

      // If name hasn't changed
      if (safeNewName === safeOldName) {
        const stat = await fs.stat(oldPath);
        return sendJson(res, 200, {
          success: true,
          oldFilename: safeOldName,
          newFilename: safeNewName,
          size: stat.size,
          updatedAt: stat.mtime.toISOString()
        });
      }

      // Check if target file already exists
      if (fsSync.existsSync(newPath)) {
        return sendError(res, 409, `A document named "${safeNewName}" already exists on disk.`);
      }

      // Perform atomic rename
      await fs.rename(oldPath, newPath);
      const stat = await fs.stat(newPath);

      // Sync state if renamed file was the last accessed file
      const state = await getSavedState();
      if (state.lastAccessedFile === safeOldName) {
        await saveState({ lastAccessedFile: safeNewName });
      }

      return sendJson(res, 200, {
        success: true,
        oldFilename: safeOldName,
        newFilename: safeNewName,
        size: stat.size,
        updatedAt: stat.mtime.toISOString()
      });
    }

    // API: Update document content
    if (pathname.startsWith('/api/documents/') && !pathname.endsWith('/rename') && method === 'PUT') {
      const rawName = pathname.slice('/api/documents/'.length);
      const safeCurrentName = sanitizeFilename(rawName);
      const currentPath = path.join(DOCS_DIR, safeCurrentName);

      const data = await parseBody(req);
      const content = typeof data.content === 'string' ? data.content : '';

      await fs.writeFile(currentPath, content, 'utf-8');
      const stat = await fs.stat(currentPath);

      return sendJson(res, 200, {
        success: true,
        filename: safeCurrentName,
        size: stat.size,
        updatedAt: stat.mtime.toISOString()
      });
    }

    // API: Delete document
    if (pathname.startsWith('/api/documents/') && method === 'DELETE') {
      const rawName = pathname.slice('/api/documents/'.length);
      const safeName = sanitizeFilename(rawName);
      const filePath = path.join(DOCS_DIR, safeName);

      try {
        await fs.unlink(filePath);

        // Sync state if deleted file was the last accessed file
        const state = await getSavedState();
        if (state.lastAccessedFile === safeName) {
          await saveState({ lastAccessedFile: null });
        }

        return sendJson(res, 200, { success: true, deleted: safeName });
      } catch (err) {
        if (err.code === 'ENOENT') {
          return sendError(res, 404, 'File not found');
        }
        return sendError(res, 500, 'Could not delete file');
      }
    }

    // API: Get app state (such as last accessed file)
    if (pathname === '/api/state' && method === 'GET') {
      const state = await getSavedState();
      return sendJson(res, 200, state);
    }

    // API: Save app state
    if (pathname === '/api/state' && method === 'POST') {
      const data = await parseBody(req);
      const updated = await saveState(data);
      return sendJson(res, 200, updated);
    }

    // API: Health / System info
    if (pathname === '/api/info' && method === 'GET') {
      return sendJson(res, 200, {
        app: 'Tranquil Typewriter',
        version: '1.0.0',
        folder: DOCS_DIR
      });
    }

    // Serve static frontend files
    let relativeFilePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const resolvedPath = path.join(PUBLIC_DIR, relativeFilePath);

    // Guard against directory traversal in static files
    if (!resolvedPath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end('Access denied');
    }

    try {
      const stats = await fs.stat(resolvedPath);
      if (stats.isDirectory()) {
        const indexPath = path.join(resolvedPath, 'index.html');
        const content = await fs.readFile(indexPath);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(content);
      }

      const ext = path.extname(resolvedPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const fileData = await fs.readFile(resolvedPath);

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache, no-store, must-revalidate'
      });
      return res.end(fileData);
    } catch (err) {
      if (err.code === 'ENOENT') {
        // Fallback to index.html for client-side routing
        try {
          const indexHtml = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'));
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          return res.end(indexHtml);
        } catch {
          res.writeHead(404);
          return res.end('Not Found');
        }
      }
      res.writeHead(500);
      return res.end('Internal Server Error');
    }
  } catch (err) {
    console.error('Server error:', err);
    sendError(res, 500, 'Server encountered an unexpected error');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Typewriter running quietly at: http://localhost:${PORT}`);
  console.log(`Documents directory: ${DOCS_DIR}`);
});
