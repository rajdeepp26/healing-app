import * as fs from 'fs';
import * as path from 'path';

const RUNS_DIR = path.join(process.cwd(), 'runs');
if (!fs.existsSync(RUNS_DIR)) fs.mkdirSync(RUNS_DIR, { recursive: true });

export function readRun(signature: string) {
  const p = path.join(RUNS_DIR, `${signature}.json`);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

export function writeRun(signature: string, obj: any) {
  const p = path.join(RUNS_DIR, `${signature}.json`);
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
}

export default { readRun, writeRun };
