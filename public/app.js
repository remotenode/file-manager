// File Manager Application
class FileManager {
  constructor() {
    this.currentPath = '';
    this.history = [];
    this.historyIndex = -1;
    this.selectedItems = new Set();
    this.clipboard = { items: [], operation: null };
    this.viewMode = 'grid';
    this.separator = '/';

    this.init();
  }

  async init() {
    // Get system info
    const systemInfo = await this.fetchAPI('/api/system');
    this.separator = systemInfo.separator;

    // Setup event listeners
    this.setupEventListeners();

    // Load quick access locations
    this.loadQuickAccess(systemInfo);

    // Load bookmarks
    this.loadBookmarks();

    // Navigate to home directory
    this.navigateTo(systemInfo.homeDir);
  }

  // API Helper
  async fetchAPI(url, options = {}) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...options.headers
        }
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'API request failed');
      }
      return data;
    } catch (error) {
      this.showToast(error.message, 'error');
      throw error;
    }
  }

  // Navigation
  async navigateTo(path) {
    try {
      const data = await this.fetchAPI(`/api/list?path=${encodeURIComponent(path)}`);

      this.currentPath = data.path;

      // Update history
      if (this.history[this.historyIndex] !== path) {
        this.history = this.history.slice(0, this.historyIndex + 1);
        this.history.push(path);
        this.historyIndex = this.history.length - 1;
      }

      // Update UI
      document.getElementById('pathInput').value = data.path;
      document.getElementById('currentPath').textContent = data.path;

      // Clear selection
      this.selectedItems.clear();
      this.updateSelectionUI();

      // Render file list
      this.renderFileList(data.items);

      // Update item count
      document.getElementById('itemCount').textContent = `${data.items.length} items`;

    } catch (error) {
      console.error('Navigation error:', error);
    }
  }

  goBack() {
    if (this.historyIndex > 0) {
      this.historyIndex--;
      this.navigateTo(this.history[this.historyIndex]);
    }
  }

  goForward() {
    if (this.historyIndex < this.history.length - 1) {
      this.historyIndex++;
      this.navigateTo(this.history[this.historyIndex]);
    }
  }

  goUp() {
    const parent = this.currentPath.split(this.separator).slice(0, -1).join(this.separator) || this.separator;
    this.navigateTo(parent);
  }

  async goHome() {
    const systemInfo = await this.fetchAPI('/api/system');
    this.navigateTo(systemInfo.homeDir);
  }

  refresh() {
    this.navigateTo(this.currentPath);
  }

  // File List Rendering
  renderFileList(items) {
    const container = document.getElementById('fileList');

    if (items.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24"><path fill="currentColor" d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.89 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-1 12H5V8h14v10z"/></svg>
          <p>This folder is empty</p>
        </div>
      `;
      return;
    }

    container.innerHTML = items.map(item => this.renderFileItem(item)).join('');

    // Add event listeners to file items
    container.querySelectorAll('.file-item').forEach(el => {
      const path = el.dataset.path;
      const isDir = el.dataset.isDirectory === 'true';

      // Click to select
      el.addEventListener('click', (e) => {
        if (e.ctrlKey || e.metaKey) {
          this.toggleSelection(path);
        } else if (e.shiftKey && this.selectedItems.size > 0) {
          // Shift-click for range selection
          this.rangeSelect(path);
        } else {
          this.selectSingle(path);
        }
      });

      // Double-click to open
      el.addEventListener('dblclick', () => {
        if (isDir) {
          this.navigateTo(path);
        } else {
          this.openFile(path);
        }
      });

      // Context menu
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!this.selectedItems.has(path)) {
          this.selectSingle(path);
        }
        this.showContextMenu(e.pageX, e.pageY, path);
      });
    });
  }

  renderFileItem(item) {
    const icon = this.getFileIcon(item);
    const size = item.isFile ? this.formatSize(item.size) : '';
    const date = new Date(item.modified).toLocaleDateString();

    return `
      <div class="file-item" data-path="${item.path}" data-is-directory="${item.isDirectory}">
        <div class="file-icon ${icon.class}">
          ${icon.svg}
        </div>
        <div class="file-name">${item.name}</div>
        <div class="file-size">${size}</div>
        <div class="file-date">${date}</div>
      </div>
    `;
  }

  getFileIcon(item) {
    if (item.isDirectory) {
      return {
        class: 'icon-folder',
        svg: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/></svg>'
      };
    }

    const ext = item.extension?.toLowerCase();
    const mime = item.mimeType || '';

    // Image files
    if (mime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.svg', '.webp'].includes(ext)) {
      return {
        class: 'icon-image',
        svg: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>'
      };
    }

    // Video files
    if (mime.startsWith('video/') || ['.mp4', '.avi', '.mkv', '.mov', '.wmv', '.webm'].includes(ext)) {
      return {
        class: 'icon-video',
        svg: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z"/></svg>'
      };
    }

    // Audio files
    if (mime.startsWith('audio/') || ['.mp3', '.wav', '.flac', '.ogg', '.aac', '.wma'].includes(ext)) {
      return {
        class: 'icon-audio',
        svg: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>'
      };
    }

    // Archive files
    if (['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2'].includes(ext)) {
      return {
        class: 'icon-archive',
        svg: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.89 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-2 6h-2v2h2v2h-2v2h-2v-2h2v-2h-2v-2h2v-2h-2V8h2v2h2v2z"/></svg>'
      };
    }

    // Code files
    if (['.js', '.ts', '.py', '.java', '.c', '.cpp', '.h', '.css', '.html', '.json', '.xml', '.sh', '.rb', '.go', '.rs'].includes(ext)) {
      return {
        class: 'icon-code',
        svg: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z"/></svg>'
      };
    }

    // Document files
    if (['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.rtf', '.odt'].includes(ext)) {
      return {
        class: 'icon-document',
        svg: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/></svg>'
      };
    }

    // Default file icon
    return {
      class: 'icon-file',
      svg: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11z"/></svg>'
    };
  }

  formatSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  // Selection
  selectSingle(path) {
    this.selectedItems.clear();
    this.selectedItems.add(path);
    this.updateSelectionUI();
  }

  toggleSelection(path) {
    if (this.selectedItems.has(path)) {
      this.selectedItems.delete(path);
    } else {
      this.selectedItems.add(path);
    }
    this.updateSelectionUI();
  }

  rangeSelect(path) {
    const items = document.querySelectorAll('.file-item');
    const paths = Array.from(items).map(el => el.dataset.path);
    const lastSelected = Array.from(this.selectedItems).pop();
    const start = paths.indexOf(lastSelected);
    const end = paths.indexOf(path);

    const range = paths.slice(Math.min(start, end), Math.max(start, end) + 1);
    range.forEach(p => this.selectedItems.add(p));
    this.updateSelectionUI();
  }

  updateSelectionUI() {
    // Update file item classes
    document.querySelectorAll('.file-item').forEach(el => {
      if (this.selectedItems.has(el.dataset.path)) {
        el.classList.add('selected');
      } else {
        el.classList.remove('selected');
      }
    });

    // Update selection actions
    const selectionActions = document.getElementById('selectionActions');
    const selectionCount = document.getElementById('selectionCount');

    if (this.selectedItems.size > 0) {
      selectionActions.style.display = 'flex';
      selectionCount.textContent = `${this.selectedItems.size} selected`;
    } else {
      selectionActions.style.display = 'none';
    }

    // Update paste button
    document.getElementById('btnPaste').disabled = this.clipboard.items.length === 0;
  }

  // File Operations
  async openFile(path) {
    try {
      const info = await this.fetchAPI(`/api/info?path=${encodeURIComponent(path)}`);
      const mime = info.mimeType || '';

      // Show preview panel
      const previewPanel = document.getElementById('previewPanel');
      const previewContent = document.getElementById('previewContent');
      const previewTitle = document.getElementById('previewTitle');

      previewTitle.textContent = info.name;
      previewPanel.classList.add('visible');

      // Handle different file types
      if (mime.startsWith('image/')) {
        previewContent.innerHTML = `<img src="/api/download?path=${encodeURIComponent(path)}" alt="${info.name}">`;
      } else if (mime.startsWith('video/')) {
        previewContent.innerHTML = `<video controls src="/api/download?path=${encodeURIComponent(path)}"></video>`;
      } else if (mime.startsWith('audio/')) {
        previewContent.innerHTML = `<audio controls src="/api/download?path=${encodeURIComponent(path)}"></audio>`;
      } else if (mime.startsWith('text/') || ['application/json', 'application/javascript', 'application/xml'].includes(mime)) {
        const data = await this.fetchAPI(`/api/read?path=${encodeURIComponent(path)}`);
        previewContent.innerHTML = `<pre>${this.escapeHtml(data.content)}</pre>`;
      } else {
        previewContent.innerHTML = `
          <div class="empty-state">
            <svg viewBox="0 0 24 24"><path fill="currentColor" d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11z"/></svg>
            <p>Preview not available</p>
            <button class="btn btn-primary" onclick="fileManager.downloadFile('${path}')">Download</button>
          </div>
        `;
      }
    } catch (error) {
      console.error('Error opening file:', error);
    }
  }

  async downloadFile(path) {
    window.open(`/api/download?path=${encodeURIComponent(path)}`, '_blank');
  }

  async createFolder() {
    const name = await this.prompt('Create Folder', 'Folder name:', 'New Folder');
    if (!name) return;

    const path = this.currentPath + this.separator + name;
    await this.fetchAPI('/api/create', {
      method: 'POST',
      body: JSON.stringify({ path, type: 'directory' })
    });

    this.showToast('Folder created successfully', 'success');
    this.refresh();
  }

  async createFile() {
    const name = await this.prompt('Create File', 'File name:', 'new-file.txt');
    if (!name) return;

    const path = this.currentPath + this.separator + name;
    await this.fetchAPI('/api/create', {
      method: 'POST',
      body: JSON.stringify({ path, type: 'file', content: '' })
    });

    this.showToast('File created successfully', 'success');
    this.refresh();
  }

  async renameItem(path) {
    const currentName = path.split(this.separator).pop();
    const newName = await this.prompt('Rename', 'New name:', currentName);
    if (!newName || newName === currentName) return;

    const newPath = path.replace(new RegExp(currentName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'), newName);
    await this.fetchAPI('/api/rename', {
      method: 'POST',
      body: JSON.stringify({ oldPath: path, newPath })
    });

    this.showToast('Renamed successfully', 'success');
    this.refresh();
  }

  async deleteItems(paths) {
    if (!await this.confirm('Delete', `Are you sure you want to delete ${paths.length} item(s)?`)) return;

    for (const path of paths) {
      await this.fetchAPI(`/api/delete?path=${encodeURIComponent(path)}`, { method: 'DELETE' });
    }

    this.showToast('Deleted successfully', 'success');
    this.selectedItems.clear();
    this.refresh();
  }

  copyItems(paths) {
    this.clipboard = { items: [...paths], operation: 'copy' };
    this.showToast(`${paths.length} item(s) copied`, 'success');
    this.updateSelectionUI();
  }

  cutItems(paths) {
    this.clipboard = { items: [...paths], operation: 'cut' };
    this.showToast(`${paths.length} item(s) cut`, 'success');
    this.updateSelectionUI();
  }

  async pasteItems() {
    if (this.clipboard.items.length === 0) return;

    for (const sourcePath of this.clipboard.items) {
      const name = sourcePath.split(this.separator).pop();
      const destPath = this.currentPath + this.separator + name;

      if (this.clipboard.operation === 'copy') {
        await this.fetchAPI('/api/copy', {
          method: 'POST',
          body: JSON.stringify({ sourcePath, destPath })
        });
      } else {
        await this.fetchAPI('/api/rename', {
          method: 'POST',
          body: JSON.stringify({ oldPath: sourcePath, newPath: destPath })
        });
      }
    }

    if (this.clipboard.operation === 'cut') {
      this.clipboard = { items: [], operation: null };
    }

    this.showToast('Pasted successfully', 'success');
    this.refresh();
  }

  async compressItems(paths) {
    const name = await this.prompt('Compress', 'Archive name:', 'archive.zip');
    if (!name) return;

    const outputPath = this.currentPath + this.separator + name;
    await this.fetchAPI('/api/compress', {
      method: 'POST',
      body: JSON.stringify({ paths, outputPath, format: 'zip' })
    });

    this.showToast('Compressed successfully', 'success');
    this.refresh();
  }

  async extractItem(path) {
    const name = path.split(this.separator).pop().replace(/\.[^.]+$/, '');
    const outputPath = this.currentPath + this.separator + name;

    await this.fetchAPI('/api/extract', {
      method: 'POST',
      body: JSON.stringify({ archivePath: path, outputPath })
    });

    this.showToast('Extracted successfully', 'success');
    this.refresh();
  }

  async showProperties(path) {
    try {
      const info = await this.fetchAPI(`/api/info?path=${encodeURIComponent(path)}`);

      const html = `
        <div class="modal-header">
          <h2>Properties</h2>
          <button class="btn btn-icon" onclick="fileManager.closeModal()">
            <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
          </button>
        </div>
        <div class="modal-body">
          <ul class="properties-list">
            <li><span class="label">Name</span><span class="value">${info.name}</span></li>
            <li><span class="label">Type</span><span class="value">${info.isDirectory ? 'Folder' : (info.mimeType || 'Unknown')}</span></li>
            <li><span class="label">Location</span><span class="value">${info.path}</span></li>
            ${info.isFile ? `<li><span class="label">Size</span><span class="value">${this.formatSize(info.size)}</span></li>` : ''}
            <li><span class="label">Modified</span><span class="value">${new Date(info.modified).toLocaleString()}</span></li>
            <li><span class="label">Created</span><span class="value">${new Date(info.created).toLocaleString()}</span></li>
          </ul>
        </div>
      `;

      this.showModal(html);
    } catch (error) {
      console.error('Error showing properties:', error);
    }
  }

  // Search
  async search(query) {
    if (!query.trim()) {
      this.refresh();
      return;
    }

    try {
      const data = await this.fetchAPI(`/api/search?path=${encodeURIComponent(this.currentPath)}&query=${encodeURIComponent(query)}`);
      this.renderFileList(data.results);
      document.getElementById('itemCount').textContent = `${data.results.length} results`;
    } catch (error) {
      console.error('Search error:', error);
    }
  }

  // Upload
  async uploadFiles(files) {
    for (const file of files) {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch(`/api/upload?path=${encodeURIComponent(this.currentPath)}`, {
        method: 'POST',
        body: formData
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Upload failed');
      }
    }

    this.showToast('Upload completed', 'success');
    this.refresh();
  }

  // Bookmarks
  async loadQuickAccess(systemInfo) {
    const container = document.getElementById('quickAccess');
    const items = systemInfo.drives.map(drive => `
      <li data-path="${drive.path}">
        <svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M2 20h20v-4H2v4zm2-3h2v2H4v-2zM2 4v4h20V4H2zm4 3H4V5h2v2zm-4 7h20v-4H2v4zm2-3h2v2H4v-2z"/></svg>
        <span>${drive.name}</span>
      </li>
    `).join('');

    container.innerHTML = items;
    container.querySelectorAll('li').forEach(el => {
      el.addEventListener('click', () => this.navigateTo(el.dataset.path));
    });
  }

  async loadBookmarks() {
    try {
      const data = await this.fetchAPI('/api/bookmarks');
      this.renderBookmarks(data.bookmarks);
    } catch (error) {
      console.error('Error loading bookmarks:', error);
    }
  }

  renderBookmarks(bookmarks) {
    const container = document.getElementById('bookmarks');

    if (bookmarks.length === 0) {
      container.innerHTML = '<li style="color: var(--text-secondary); font-size: 12px;">No bookmarks yet</li>';
      return;
    }

    container.innerHTML = bookmarks.map(b => `
      <li data-path="${b.path}" data-id="${b.id}">
        <svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z"/></svg>
        <span>${b.name}</span>
      </li>
    `).join('');

    container.querySelectorAll('li').forEach(el => {
      el.addEventListener('click', () => this.navigateTo(el.dataset.path));
    });
  }

  async addBookmark() {
    const name = await this.prompt('Add Bookmark', 'Bookmark name:', this.currentPath.split(this.separator).pop());
    if (!name) return;

    await this.fetchAPI('/api/bookmarks', {
      method: 'POST',
      body: JSON.stringify({ path: this.currentPath, name })
    });

    this.showToast('Bookmark added', 'success');
    this.loadBookmarks();
  }

  // Context Menu
  showContextMenu(x, y, path) {
    const menu = document.getElementById('contextMenu');
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    menu.classList.add('visible');
    menu.dataset.path = path;

    // Adjust position if menu goes off screen
    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth) {
      menu.style.left = `${x - rect.width}px`;
    }
    if (rect.bottom > window.innerHeight) {
      menu.style.top = `${y - rect.height}px`;
    }
  }

  hideContextMenu() {
    document.getElementById('contextMenu').classList.remove('visible');
  }

  // Modal
  showModal(html) {
    const modal = document.getElementById('modalOverlay');
    const content = document.getElementById('modalContent');
    content.innerHTML = html;
    modal.classList.add('visible');
  }

  closeModal() {
    document.getElementById('modalOverlay').classList.remove('visible');
  }

  async prompt(title, label, defaultValue = '') {
    return new Promise(resolve => {
      const html = `
        <div class="modal-header">
          <h2>${title}</h2>
          <button class="btn btn-icon" onclick="fileManager.closeModal(); fileManager.promptResolve(null);">
            <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
          </button>
        </div>
        <div class="modal-body">
          <div class="form-group">
            <label>${label}</label>
            <input type="text" id="promptInput" value="${defaultValue}">
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-text" onclick="fileManager.closeModal(); fileManager.promptResolve(null);">Cancel</button>
          <button class="btn btn-primary" onclick="fileManager.closeModal(); fileManager.promptResolve(document.getElementById('promptInput').value);">OK</button>
        </div>
      `;

      this.showModal(html);
      this.promptResolve = resolve;

      // Focus input
      setTimeout(() => {
        const input = document.getElementById('promptInput');
        input.focus();
        input.select();

        // Handle Enter key
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            this.closeModal();
            resolve(input.value);
          }
        });
      }, 100);
    });
  }

  async confirm(title, message) {
    return new Promise(resolve => {
      const html = `
        <div class="modal-header">
          <h2>${title}</h2>
          <button class="btn btn-icon" onclick="fileManager.closeModal(); fileManager.confirmResolve(false);">
            <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
          </button>
        </div>
        <div class="modal-body">
          <p>${message}</p>
        </div>
        <div class="modal-footer">
          <button class="btn btn-text" onclick="fileManager.closeModal(); fileManager.confirmResolve(false);">Cancel</button>
          <button class="btn btn-primary btn-danger" onclick="fileManager.closeModal(); fileManager.confirmResolve(true);">Delete</button>
        </div>
      `;

      this.showModal(html);
      this.confirmResolve = resolve;
    });
  }

  // Toast notifications
  showToast(message, type = 'info') {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 3000);
  }

  // Utility
  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // Event Listeners
  setupEventListeners() {
    // Navigation buttons
    document.getElementById('btnBack').addEventListener('click', () => this.goBack());
    document.getElementById('btnForward').addEventListener('click', () => this.goForward());
    document.getElementById('btnUp').addEventListener('click', () => this.goUp());
    document.getElementById('btnRefresh').addEventListener('click', () => this.refresh());
    document.getElementById('btnHome').addEventListener('click', () => this.goHome());

    // Path input
    document.getElementById('pathInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        this.navigateTo(e.target.value);
      }
    });

    // Search
    document.getElementById('searchInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        this.search(e.target.value);
      }
    });
    document.getElementById('btnSearch').addEventListener('click', () => {
      this.search(document.getElementById('searchInput').value);
    });

    // View toggle
    document.getElementById('btnGridView').addEventListener('click', () => {
      this.viewMode = 'grid';
      document.getElementById('fileList').className = 'file-list grid-view';
      document.getElementById('btnGridView').classList.add('active');
      document.getElementById('btnListView').classList.remove('active');
    });

    document.getElementById('btnListView').addEventListener('click', () => {
      this.viewMode = 'list';
      document.getElementById('fileList').className = 'file-list list-view';
      document.getElementById('btnListView').classList.add('active');
      document.getElementById('btnGridView').classList.remove('active');
    });

    // Action buttons
    document.getElementById('btnNewFolder').addEventListener('click', () => this.createFolder());
    document.getElementById('btnNewFile').addEventListener('click', () => this.createFile());
    document.getElementById('btnBookmark').addEventListener('click', () => this.addBookmark());

    // Selection actions
    document.getElementById('btnCopy').addEventListener('click', () => this.copyItems(Array.from(this.selectedItems)));
    document.getElementById('btnCut').addEventListener('click', () => this.cutItems(Array.from(this.selectedItems)));
    document.getElementById('btnPaste').addEventListener('click', () => this.pasteItems());
    document.getElementById('btnDelete').addEventListener('click', () => this.deleteItems(Array.from(this.selectedItems)));
    document.getElementById('btnCompress').addEventListener('click', () => this.compressItems(Array.from(this.selectedItems)));

    // Upload
    document.getElementById('btnUpload').addEventListener('click', () => {
      document.getElementById('fileUploadInput').click();
    });

    document.getElementById('fileUploadInput').addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        this.uploadFiles(e.target.files);
      }
    });

    // Close preview panel
    document.getElementById('btnClosePreview').addEventListener('click', () => {
      document.getElementById('previewPanel').classList.remove('visible');
    });

    // Context menu
    document.getElementById('contextMenu').addEventListener('click', (e) => {
      const action = e.target.dataset.action;
      const path = document.getElementById('contextMenu').dataset.path;

      if (!action) return;

      switch (action) {
        case 'open':
          const item = document.querySelector(`.file-item[data-path="${path}"]`);
          if (item.dataset.isDirectory === 'true') {
            this.navigateTo(path);
          } else {
            this.openFile(path);
          }
          break;
        case 'download':
          this.downloadFile(path);
          break;
        case 'copy':
          this.copyItems(Array.from(this.selectedItems));
          break;
        case 'cut':
          this.cutItems(Array.from(this.selectedItems));
          break;
        case 'paste':
          this.pasteItems();
          break;
        case 'rename':
          this.renameItem(path);
          break;
        case 'delete':
          this.deleteItems(Array.from(this.selectedItems));
          break;
        case 'compress':
          this.compressItems(Array.from(this.selectedItems));
          break;
        case 'extract':
          this.extractItem(path);
          break;
        case 'info':
          this.showProperties(path);
          break;
      }

      this.hideContextMenu();
    });

    // Hide context menu on click outside
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.context-menu')) {
        this.hideContextMenu();
      }
    });

    // Hide modal on click outside
    document.getElementById('modalOverlay').addEventListener('click', (e) => {
      if (e.target.id === 'modalOverlay') {
        this.closeModal();
      }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      // Ignore if input is focused
      if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') {
        return;
      }

      if (e.key === 'Delete') {
        if (this.selectedItems.size > 0) {
          this.deleteItems(Array.from(this.selectedItems));
        }
      } else if (e.key === 'F2' && this.selectedItems.size === 1) {
        this.renameItem(Array.from(this.selectedItems)[0]);
      } else if (e.ctrlKey || e.metaKey) {
        switch (e.key.toLowerCase()) {
          case 'c':
            if (this.selectedItems.size > 0) {
              e.preventDefault();
              this.copyItems(Array.from(this.selectedItems));
            }
            break;
          case 'x':
            if (this.selectedItems.size > 0) {
              e.preventDefault();
              this.cutItems(Array.from(this.selectedItems));
            }
            break;
          case 'v':
            e.preventDefault();
            this.pasteItems();
            break;
          case 'a':
            e.preventDefault();
            document.querySelectorAll('.file-item').forEach(el => {
              this.selectedItems.add(el.dataset.path);
            });
            this.updateSelectionUI();
            break;
        }
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        this.goUp();
      }
    });

    // Drag and drop
    const fileBrowser = document.getElementById('fileBrowser');

    fileBrowser.addEventListener('dragover', (e) => {
      e.preventDefault();
      fileBrowser.classList.add('drag-over');
    });

    fileBrowser.addEventListener('dragleave', () => {
      fileBrowser.classList.remove('drag-over');
    });

    fileBrowser.addEventListener('drop', (e) => {
      e.preventDefault();
      fileBrowser.classList.remove('drag-over');

      if (e.dataTransfer.files.length > 0) {
        this.uploadFiles(e.dataTransfer.files);
      }
    });
  }
}

// Initialize app
const fileManager = new FileManager();
