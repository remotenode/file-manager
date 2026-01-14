const express = require('express');
const path = require('path');
const fs = require('fs');
const fsPromises = require('fs').promises;
const mime = require('mime-types');
const archiver = require('archiver');
const unzipper = require('unzipper');
const multer = require('multer');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = req.body.path || os.homedir();
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    cb(null, file.originalname);
  }
});
const upload = multer({ storage });

// Get the base path (user's home directory or root)
const getBasePath = () => {
  return process.platform === 'win32' ? 'C:\\' : '/';
};

// Normalize and validate path to prevent directory traversal
const normalizePath = (inputPath) => {
  if (!inputPath) {
    return os.homedir();
  }
  return path.resolve(inputPath);
};

// Get file/folder info
const getItemInfo = async (itemPath) => {
  try {
    const stats = await fsPromises.stat(itemPath);
    const name = path.basename(itemPath);
    return {
      name,
      path: itemPath,
      isDirectory: stats.isDirectory(),
      isFile: stats.isFile(),
      size: stats.size,
      modified: stats.mtime,
      created: stats.birthtime,
      extension: stats.isFile() ? path.extname(name).toLowerCase() : null,
      mimeType: stats.isFile() ? mime.lookup(name) || 'application/octet-stream' : null
    };
  } catch (error) {
    return null;
  }
};

// API: List directory contents
app.get('/api/list', async (req, res) => {
  try {
    const dirPath = normalizePath(req.query.path);

    // Check if path exists and is a directory
    const stats = await fsPromises.stat(dirPath);
    if (!stats.isDirectory()) {
      return res.status(400).json({ error: 'Path is not a directory' });
    }

    const items = await fsPromises.readdir(dirPath);
    const itemsInfo = await Promise.all(
      items.map(async (item) => {
        const itemPath = path.join(dirPath, item);
        return await getItemInfo(itemPath);
      })
    );

    // Filter out null items (permission denied, etc.)
    const validItems = itemsInfo.filter(item => item !== null);

    // Sort: directories first, then files, alphabetically
    validItems.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name);
    });

    res.json({
      path: dirPath,
      parent: path.dirname(dirPath),
      items: validItems,
      separator: path.sep
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: Get file info
app.get('/api/info', async (req, res) => {
  try {
    const itemPath = normalizePath(req.query.path);
    const info = await getItemInfo(itemPath);
    if (!info) {
      return res.status(404).json({ error: 'Item not found' });
    }
    res.json(info);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: Read file content
app.get('/api/read', async (req, res) => {
  try {
    const filePath = normalizePath(req.query.path);
    const stats = await fsPromises.stat(filePath);

    if (stats.isDirectory()) {
      return res.status(400).json({ error: 'Cannot read directory as file' });
    }

    const mimeType = mime.lookup(filePath) || 'application/octet-stream';

    // For text files, return content
    if (mimeType.startsWith('text/') ||
        ['application/json', 'application/javascript', 'application/xml'].includes(mimeType)) {
      const content = await fsPromises.readFile(filePath, 'utf-8');
      return res.json({ content, mimeType });
    }

    // For binary files, send as download
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${path.basename(filePath)}"`);
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: Download file
app.get('/api/download', async (req, res) => {
  try {
    const filePath = normalizePath(req.query.path);
    const stats = await fsPromises.stat(filePath);

    if (stats.isDirectory()) {
      // Create zip archive for directory
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}.zip"`);

      const archive = archiver('zip', { zlib: { level: 9 } });
      archive.pipe(res);
      archive.directory(filePath, path.basename(filePath));
      await archive.finalize();
    } else {
      const mimeType = mime.lookup(filePath) || 'application/octet-stream';
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
      fs.createReadStream(filePath).pipe(res);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: Create file or directory
app.post('/api/create', async (req, res) => {
  try {
    const { path: itemPath, type, content = '' } = req.body;
    const normalizedPath = normalizePath(itemPath);

    if (type === 'directory') {
      await fsPromises.mkdir(normalizedPath, { recursive: true });
    } else {
      await fsPromises.writeFile(normalizedPath, content);
    }

    const info = await getItemInfo(normalizedPath);
    res.json({ success: true, item: info });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: Delete file or directory
app.delete('/api/delete', async (req, res) => {
  try {
    const itemPath = normalizePath(req.query.path);
    const stats = await fsPromises.stat(itemPath);

    if (stats.isDirectory()) {
      await fsPromises.rm(itemPath, { recursive: true, force: true });
    } else {
      await fsPromises.unlink(itemPath);
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: Rename/Move file or directory
app.post('/api/rename', async (req, res) => {
  try {
    const { oldPath, newPath } = req.body;
    const normalizedOldPath = normalizePath(oldPath);
    const normalizedNewPath = normalizePath(newPath);

    await fsPromises.rename(normalizedOldPath, normalizedNewPath);
    const info = await getItemInfo(normalizedNewPath);
    res.json({ success: true, item: info });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: Copy file or directory
app.post('/api/copy', async (req, res) => {
  try {
    const { sourcePath, destPath } = req.body;
    const normalizedSource = normalizePath(sourcePath);
    const normalizedDest = normalizePath(destPath);

    const stats = await fsPromises.stat(normalizedSource);

    if (stats.isDirectory()) {
      await copyDirectory(normalizedSource, normalizedDest);
    } else {
      await fsPromises.copyFile(normalizedSource, normalizedDest);
    }

    const info = await getItemInfo(normalizedDest);
    res.json({ success: true, item: info });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Helper: Copy directory recursively
async function copyDirectory(src, dest) {
  await fsPromises.mkdir(dest, { recursive: true });
  const entries = await fsPromises.readdir(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      await copyDirectory(srcPath, destPath);
    } else {
      await fsPromises.copyFile(srcPath, destPath);
    }
  }
}

// API: Search files
app.get('/api/search', async (req, res) => {
  try {
    const { path: searchPath, query, type } = req.query;
    const normalizedPath = normalizePath(searchPath);
    const results = [];
    const maxResults = 100;

    await searchDirectory(normalizedPath, query.toLowerCase(), type, results, maxResults);

    res.json({ results });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Helper: Search directory recursively
async function searchDirectory(dirPath, query, type, results, maxResults) {
  if (results.length >= maxResults) return;

  try {
    const items = await fsPromises.readdir(dirPath);

    for (const item of items) {
      if (results.length >= maxResults) break;

      const itemPath = path.join(dirPath, item);
      try {
        const info = await getItemInfo(itemPath);
        if (!info) continue;

        const matchesQuery = item.toLowerCase().includes(query);
        const matchesType = !type ||
          (type === 'directory' && info.isDirectory) ||
          (type === 'file' && info.isFile) ||
          (info.extension && info.extension.slice(1) === type);

        if (matchesQuery && matchesType) {
          results.push(info);
        }

        if (info.isDirectory) {
          await searchDirectory(itemPath, query, type, results, maxResults);
        }
      } catch (e) {
        // Skip items we can't access
      }
    }
  } catch (e) {
    // Skip directories we can't access
  }
}

// API: Compress files
app.post('/api/compress', async (req, res) => {
  try {
    const { paths, outputPath, format = 'zip' } = req.body;
    const normalizedOutput = normalizePath(outputPath);

    const output = fs.createWriteStream(normalizedOutput);
    const archive = archiver(format, { zlib: { level: 9 } });

    archive.pipe(output);

    for (const itemPath of paths) {
      const normalizedPath = normalizePath(itemPath);
      const stats = await fsPromises.stat(normalizedPath);
      const name = path.basename(normalizedPath);

      if (stats.isDirectory()) {
        archive.directory(normalizedPath, name);
      } else {
        archive.file(normalizedPath, { name });
      }
    }

    await archive.finalize();

    await new Promise((resolve, reject) => {
      output.on('close', resolve);
      output.on('error', reject);
    });

    const info = await getItemInfo(normalizedOutput);
    res.json({ success: true, item: info });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: Extract archive
app.post('/api/extract', async (req, res) => {
  try {
    const { archivePath, outputPath } = req.body;
    const normalizedArchive = normalizePath(archivePath);
    const normalizedOutput = normalizePath(outputPath);

    await fsPromises.mkdir(normalizedOutput, { recursive: true });

    await fs.createReadStream(normalizedArchive)
      .pipe(unzipper.Extract({ path: normalizedOutput }))
      .promise();

    res.json({ success: true, path: normalizedOutput });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: Upload file
app.post('/api/upload', (req, res) => {
  const uploadPath = req.query.path || os.homedir();

  const uploadStorage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, uploadPath);
    },
    filename: (req, file, cb) => {
      cb(null, file.originalname);
    }
  });

  const uploadHandler = multer({ storage: uploadStorage }).single('file');

  uploadHandler(req, res, async (err) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const info = await getItemInfo(req.file.path);
    res.json({ success: true, item: info });
  });
});

// API: Get disk/system info
app.get('/api/system', async (req, res) => {
  try {
    const homeDir = os.homedir();
    const platform = os.platform();
    const drives = [];

    if (platform === 'win32') {
      // On Windows, list available drives
      for (let i = 65; i <= 90; i++) {
        const drive = String.fromCharCode(i) + ':\\';
        try {
          await fsPromises.access(drive);
          drives.push({ path: drive, name: drive });
        } catch (e) {
          // Drive doesn't exist
        }
      }
    } else {
      // On Unix-like systems, add common locations
      drives.push(
        { path: '/', name: 'Root' },
        { path: homeDir, name: 'Home' }
      );

      // Add common mount points
      const mountPoints = ['/media', '/mnt', '/Volumes'];
      for (const mp of mountPoints) {
        try {
          await fsPromises.access(mp);
          drives.push({ path: mp, name: path.basename(mp) });
        } catch (e) {
          // Mount point doesn't exist
        }
      }
    }

    res.json({
      platform,
      homeDir,
      drives,
      separator: path.sep
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: Get bookmarks (stored in memory for simplicity)
let bookmarks = [];

app.get('/api/bookmarks', (req, res) => {
  res.json({ bookmarks });
});

app.post('/api/bookmarks', async (req, res) => {
  try {
    const { path: bookmarkPath, name } = req.body;
    const normalizedPath = normalizePath(bookmarkPath);

    // Verify path exists
    await fsPromises.access(normalizedPath);

    const bookmark = {
      id: Date.now().toString(),
      path: normalizedPath,
      name: name || path.basename(normalizedPath)
    };

    bookmarks.push(bookmark);
    res.json({ success: true, bookmark });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/bookmarks/:id', (req, res) => {
  bookmarks = bookmarks.filter(b => b.id !== req.params.id);
  res.json({ success: true });
});

// Serve the frontend
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.listen(PORT, () => {
  console.log(`File Manager running at http://localhost:${PORT}`);
  console.log(`Starting in: ${os.homedir()}`);
});

module.exports = app;
