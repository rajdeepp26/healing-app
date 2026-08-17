import * as fs from 'fs';
import * as path from 'path';
import { parseUnifiedDiff } from './diffParser';

export function applyDiffToScratch(diff: string, repoPath: string) {
  // For PoC: support only simple additions — append added lines to target file
  const hunks = parseUnifiedDiff(diff);
  const applied: Array<{ file: string; path: string }> = [];
  for (const h of hunks) {
    const target = path.join(repoPath, h.file.replace(/^b\//, ''));
    if (!fs.existsSync(target)) throw new Error(`target file not found: ${target}`);
    const orig = fs.readFileSync(target, 'utf8');
    const patched = orig + '\n' + h.additions.join('\n') + '\n';
    const scratch = target + '.scratch';
    fs.writeFileSync(scratch, patched, 'utf8');
    applied.push({ file: h.file, path: scratch });
  }
  return applied;
}

export function promoteScratchToReal(scratchPath: string) {
  const realPath = scratchPath.replace(/\.scratch$/, '');
  fs.copyFileSync(scratchPath, realPath);
}

export default { applyDiffToScratch, promoteScratchToReal };
