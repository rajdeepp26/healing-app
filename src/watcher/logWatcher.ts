import * as fs from 'fs';
import { EventEmitter } from 'events';
import cursorStore from '../state/cursorStore';
import env from '../config/env';

export class LogWatcher extends EventEmitter {
  private path: string;
  private fd: number | null = null;

  constructor(pathToLog?: string) {
    super();
    this.path = pathToLog || env.LOG_FILE_PATH;
  }

  start() {
    const cursor = cursorStore.readCursor();
    const startOffset = cursor.offset || 0;
    this.readFrom(startOffset).catch((e) => this.emit('error', e));
    // watch for changes
    fs.watch(this.path, (_ev, _fn) => {
      this.readFrom(cursorStore.readCursor().offset || 0).catch((e) => this.emit('error', e));
    });
  }

  private async readFrom(offset: number) {
    if (!fs.existsSync(this.path)) return;
    const stat = fs.statSync(this.path);
    const size = stat.size;
    if (size <= offset) return;
    const stream = fs.createReadStream(this.path, { start: offset, end: size });
    let buf = '';
    for await (const chunk of stream) {
      buf += chunk.toString();
      let idx: number;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (line) this.emit('line', line);
      }
    }
    // update cursor to file end
    cursorStore.writeCursor(size);
  }
}

export default LogWatcher;
