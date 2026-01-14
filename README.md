# File Manager

A web-based file manager inspired by ES File Explorer. Browse, manage, and organize your files through an intuitive web interface.

## Features

- **File Browsing**: Navigate through directories with an intuitive interface
- **Multiple Views**: Switch between grid and list views
- **File Operations**: Create, copy, move, rename, and delete files and folders
- **File Preview**: Preview text files, images, videos, and audio files
- **Search**: Search for files and folders by name
- **Compression**: Create and extract ZIP archives
- **Upload/Download**: Upload files via drag-and-drop or download files/folders
- **Bookmarks**: Save frequently accessed directories for quick access
- **Keyboard Shortcuts**: Use familiar shortcuts (Ctrl+C, Ctrl+V, Delete, F2, etc.)
- **Context Menu**: Right-click for quick access to file operations

## Installation

```bash
npm install
```

## Usage

Start the server:

```bash
npm start
```

Then open http://localhost:3000 in your browser.

## Keyboard Shortcuts

- `Ctrl+C` / `Cmd+C`: Copy selected items
- `Ctrl+X` / `Cmd+X`: Cut selected items
- `Ctrl+V` / `Cmd+V`: Paste items
- `Ctrl+A` / `Cmd+A`: Select all items
- `Delete`: Delete selected items
- `F2`: Rename selected item
- `Backspace`: Go to parent directory

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/list?path=` | List directory contents |
| GET | `/api/info?path=` | Get file/folder info |
| GET | `/api/read?path=` | Read file content |
| GET | `/api/download?path=` | Download file/folder |
| GET | `/api/search?path=&query=` | Search for files |
| GET | `/api/system` | Get system info |
| GET | `/api/bookmarks` | List bookmarks |
| POST | `/api/create` | Create file/folder |
| POST | `/api/rename` | Rename/move file/folder |
| POST | `/api/copy` | Copy file/folder |
| POST | `/api/compress` | Create archive |
| POST | `/api/extract` | Extract archive |
| POST | `/api/upload?path=` | Upload file |
| POST | `/api/bookmarks` | Add bookmark |
| DELETE | `/api/delete?path=` | Delete file/folder |
| DELETE | `/api/bookmarks/:id` | Remove bookmark |

## Testing

Run the test suite (server must be running):

```bash
npm start &
npm test
```

## License

MIT
