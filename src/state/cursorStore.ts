import * as fs from 'fs';
import * as path from 'path';

const CURSOR_FILE = path.join(process.cwd(), 'cursor.json');

export function readCursor() {
  try {
    if (!fs.existsSync(CURSOR_FILE)) return { offset: 0, updatedAt: null };
    const raw = fs.readFileSync(CURSOR_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    return { offset: 0, updatedAt: null };
  }
}

export function writeCursor(offset: number) {
  fs.writeFileSync(CURSOR_FILE, JSON.stringify({ offset, updatedAt: new Date().toISOString() }, null, 2));
}

export default { readCursor, writeCursor };
