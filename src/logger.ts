import * as fs from 'fs';
import * as path from 'path';

export function info(msg: string, meta?: any) {
  console.log(JSON.stringify({ level: 'info', message: msg, ...meta }));
}

export function error(msg: string, meta?: any) {
  console.error(JSON.stringify({ level: 'error', message: msg, ...meta }));
}

export function writeRunTrace(signature: string, obj: any) {
  const runsDir = path.join(process.cwd(), 'runs');
  if (!fs.existsSync(runsDir)) fs.mkdirSync(runsDir, { recursive: true });
  const p = path.join(runsDir, `${signature}.json`);
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
}

export default { info, error, writeRunTrace };
