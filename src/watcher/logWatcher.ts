import * as fs from 'fs';
import { EventEmitter } from 'events';
import cursorStore from '../state/cursorStore';
import env from '../config/env';
import logger from '../logger';

const POLL_MS = 300;

export class LogWatcher extends EventEmitter {
  private path: string;
  private reading = false;
  private leftover = '';
  private timer: NodeJS.Timeout | null = null;

  constructor(pathToLog?: string) {
    super();
    this.path = pathToLog || env.LOG_FILE_PATH;
  }

  start() {
    logger.info('watching log file', { path: this.path, offset: this.currentOffset() });
    this.tick();
    // Poll by size. fs.watch on macOS often does not fire for appends to an open log file.
    this.timer = setInterval(() => this.tick(), POLL_MS);
    fs.watchFile(this.path, { interval: POLL_MS, persistent: true }, () => this.tick());
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    fs.unwatchFile(this.path);
  }

  private tick() {
    this.readFrom(this.currentOffset()).catch((e) => this.emit('error', e));
  }

  private currentOffset(): number {
    const stored = cursorStore.readCursor().offset || 0;
    if (!fs.existsSync(this.path)) return stored;
    const size = fs.statSync(this.path).size;
    if (size < stored) {
      logger.info('log truncated; resetting cursor to 0', { previousOffset: stored, size });
      this.leftover = '';
      cursorStore.writeCursor(0);
      return 0;
    }
    return stored;
  }

  private async readFrom(offset: number) {
    if (!fs.existsSync(this.path) || this.reading) return;
    this.reading = true;
    try {
      const size = fs.statSync(this.path).size;
      if (size <= offset) return;
      const stream = fs.createReadStream(this.path, { start: offset, end: size - 1 });
      let buf = this.leftover;
      for await (const chunk of stream) {
        buf += chunk.toString();
        let idx: number;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (line) this.emit('line', line);
        }
      }
      this.leftover = buf;
      cursorStore.writeCursor(size);
    } finally {
      this.reading = false;
    }
    const nextOffset = this.currentOffset();
    if (fs.existsSync(this.path) && fs.statSync(this.path).size > nextOffset) {
      await this.readFrom(nextOffset);
    }
  }
}

export default LogWatcher;
