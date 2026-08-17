import * as fs from 'fs';
import { applyUnifiedDiff } from './diffParser';

export function applyDiffToContent(original: string, diff: string): string {
  return applyUnifiedDiff(original, diff);
}

export function writeScratch(realPath: string, patchedContent: string): string {
  const scratch = realPath + '.scratch';
  fs.writeFileSync(scratch, patchedContent, 'utf8');
  return scratch;
}

export function promoteScratchToReal(scratchPath: string) {
  const realPath = scratchPath.replace(/\.scratch$/, '');
  fs.copyFileSync(scratchPath, realPath);
}

export default { applyDiffToContent, writeScratch, promoteScratchToReal };
