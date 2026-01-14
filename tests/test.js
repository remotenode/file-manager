const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');

const BASE_URL = 'http://localhost:3000';
let testsPassed = 0;
let testsFailed = 0;

// Helper to make API requests
function makeRequest(method, endpoint, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(endpoint, BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: {
        'Content-Type': 'application/json'
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, data });
        }
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

// Test runner
function test(name, fn) {
  return async () => {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      testsPassed++;
    } catch (error) {
      console.log(`  ✗ ${name}`);
      console.log(`    Error: ${error.message}`);
      testsFailed++;
    }
  };
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

// Tests
const tests = [
  test('GET /api/system returns system info', async () => {
    const { status, data } = await makeRequest('GET', '/api/system');
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(data.homeDir, 'Missing homeDir');
    assert(data.platform, 'Missing platform');
    assert(Array.isArray(data.drives), 'drives should be an array');
  }),

  test('GET /api/list returns directory contents', async () => {
    const homeDir = os.homedir();
    const { status, data } = await makeRequest('GET', `/api/list?path=${encodeURIComponent(homeDir)}`);
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(data.path === homeDir, `Path mismatch: ${data.path} !== ${homeDir}`);
    assert(Array.isArray(data.items), 'items should be an array');
  }),

  test('GET /api/info returns file info', async () => {
    const homeDir = os.homedir();
    const { status, data } = await makeRequest('GET', `/api/info?path=${encodeURIComponent(homeDir)}`);
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(data.isDirectory === true, 'Home directory should be a directory');
    assert(data.name, 'Missing name');
  }),

  test('POST /api/create creates a new folder', async () => {
    const testPath = path.join(os.tmpdir(), 'file-manager-test-' + Date.now());
    const { status, data } = await makeRequest('POST', '/api/create', {
      path: testPath,
      type: 'directory'
    });
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(data.success === true, 'Expected success to be true');
    assert(fs.existsSync(testPath), 'Folder should exist');

    // Cleanup
    fs.rmdirSync(testPath);
  }),

  test('POST /api/create creates a new file', async () => {
    const testPath = path.join(os.tmpdir(), 'file-manager-test-' + Date.now() + '.txt');
    const { status, data } = await makeRequest('POST', '/api/create', {
      path: testPath,
      type: 'file',
      content: 'Hello, World!'
    });
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(data.success === true, 'Expected success to be true');
    assert(fs.existsSync(testPath), 'File should exist');
    assert(fs.readFileSync(testPath, 'utf-8') === 'Hello, World!', 'Content mismatch');

    // Cleanup
    fs.unlinkSync(testPath);
  }),

  test('POST /api/rename renames a file', async () => {
    const oldPath = path.join(os.tmpdir(), 'file-manager-old-' + Date.now() + '.txt');
    const newPath = path.join(os.tmpdir(), 'file-manager-new-' + Date.now() + '.txt');

    fs.writeFileSync(oldPath, 'test content');

    const { status, data } = await makeRequest('POST', '/api/rename', {
      oldPath,
      newPath
    });
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(data.success === true, 'Expected success to be true');
    assert(!fs.existsSync(oldPath), 'Old file should not exist');
    assert(fs.existsSync(newPath), 'New file should exist');

    // Cleanup
    fs.unlinkSync(newPath);
  }),

  test('POST /api/copy copies a file', async () => {
    const sourcePath = path.join(os.tmpdir(), 'file-manager-source-' + Date.now() + '.txt');
    const destPath = path.join(os.tmpdir(), 'file-manager-dest-' + Date.now() + '.txt');

    fs.writeFileSync(sourcePath, 'test content');

    const { status, data } = await makeRequest('POST', '/api/copy', {
      sourcePath,
      destPath
    });
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(data.success === true, 'Expected success to be true');
    assert(fs.existsSync(sourcePath), 'Source file should exist');
    assert(fs.existsSync(destPath), 'Destination file should exist');
    assert(fs.readFileSync(destPath, 'utf-8') === 'test content', 'Content mismatch');

    // Cleanup
    fs.unlinkSync(sourcePath);
    fs.unlinkSync(destPath);
  }),

  test('DELETE /api/delete deletes a file', async () => {
    const testPath = path.join(os.tmpdir(), 'file-manager-delete-' + Date.now() + '.txt');
    fs.writeFileSync(testPath, 'test content');

    const { status, data } = await makeRequest('DELETE', `/api/delete?path=${encodeURIComponent(testPath)}`);
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(data.success === true, 'Expected success to be true');
    assert(!fs.existsSync(testPath), 'File should not exist');
  }),

  test('GET /api/search finds files', async () => {
    // Create a test file
    const testDir = path.join(os.tmpdir(), 'file-manager-search-' + Date.now());
    const testFile = path.join(testDir, 'searchable-file.txt');
    fs.mkdirSync(testDir);
    fs.writeFileSync(testFile, 'test content');

    const { status, data } = await makeRequest('GET', `/api/search?path=${encodeURIComponent(testDir)}&query=searchable`);
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(Array.isArray(data.results), 'results should be an array');
    assert(data.results.length > 0, 'Should find at least one result');
    assert(data.results[0].name.includes('searchable'), 'Result should contain search term');

    // Cleanup
    fs.unlinkSync(testFile);
    fs.rmdirSync(testDir);
  }),

  test('GET /api/bookmarks returns bookmarks list', async () => {
    const { status, data } = await makeRequest('GET', '/api/bookmarks');
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(Array.isArray(data.bookmarks), 'bookmarks should be an array');
  }),

  test('POST /api/bookmarks adds a bookmark', async () => {
    const { status, data } = await makeRequest('POST', '/api/bookmarks', {
      path: os.homedir(),
      name: 'Test Bookmark'
    });
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(data.success === true, 'Expected success to be true');
    assert(data.bookmark.name === 'Test Bookmark', 'Bookmark name mismatch');
  }),

  test('GET /api/read reads text file content', async () => {
    const testPath = path.join(os.tmpdir(), 'file-manager-read-' + Date.now() + '.txt');
    fs.writeFileSync(testPath, 'Hello, File Manager!');

    const { status, data } = await makeRequest('GET', `/api/read?path=${encodeURIComponent(testPath)}`);
    assert(status === 200, `Expected status 200, got ${status}`);
    assert(data.content === 'Hello, File Manager!', 'Content mismatch');

    // Cleanup
    fs.unlinkSync(testPath);
  })
];

// Run tests
async function runTests() {
  console.log('\nFile Manager API Tests\n');
  console.log('='.repeat(40));

  for (const testFn of tests) {
    await testFn();
  }

  console.log('='.repeat(40));
  console.log(`\nResults: ${testsPassed} passed, ${testsFailed} failed\n`);

  process.exit(testsFailed > 0 ? 1 : 0);
}

// Wait for server to be ready
function waitForServer(retries = 10) {
  return new Promise((resolve, reject) => {
    const check = (attempt) => {
      makeRequest('GET', '/api/system')
        .then(() => resolve())
        .catch(() => {
          if (attempt < retries) {
            setTimeout(() => check(attempt + 1), 500);
          } else {
            reject(new Error('Server not available'));
          }
        });
    };
    check(0);
  });
}

// Main
(async () => {
  console.log('Waiting for server...');
  try {
    await waitForServer();
    await runTests();
  } catch (error) {
    console.error('Failed to connect to server:', error.message);
    console.log('\nMake sure the server is running: npm start');
    process.exit(1);
  }
})();
