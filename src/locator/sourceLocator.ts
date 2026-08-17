import * as fs from 'fs';
import * as path from 'path';
import env from '../config/env';

export type SourceLocation = {
  filePath: string;
  line: number;
  fileContent: string;
  snippet: string;
};

export function locate(stack: string): SourceLocation | null {
  // Find first in-repo frame matching APP1_REPO_PATH
  const lines = stack.split('\n');
  for (const line of lines) {
    const m = line.match(/\((.*?):(\d+):(\d+)\)/) || line.match(/at (.*?):(\d+):(\d+)/);
    if (m) {
      const filePath = m[1];
      if (filePath.includes(env.APP1_REPO_PATH) || filePath.includes('/src/')) {
        const abs = path.isAbsolute(filePath) ? filePath : path.join(process.cwd(), filePath);
        if (!fs.existsSync(abs)) continue;
        const content = fs.readFileSync(abs, 'utf8');
        const lineNum = parseInt(m[2], 10) || 1;
        const linesArr = content.split('\n');
        const start = Math.max(0, lineNum - 5);
        const end = Math.min(linesArr.length, lineNum + 5);
        const snippet = linesArr.slice(start, end).map((ln, idx) => `${start + idx + 1}: ${ln}`).join('\n');
        return { filePath: abs, line: lineNum, fileContent: content, snippet };
      }
    }
  }
  return null;
}

export default { locate };
