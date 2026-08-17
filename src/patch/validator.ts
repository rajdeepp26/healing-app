import { exec } from 'child_process';
import * as fs from 'fs';

export function tscCheck(repoPath: string): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    exec('npx tsc --noEmit', { cwd: repoPath }, (err, stdout, stderr) => {
      if (err) {
        resolve({ ok: false, output: stdout + '\n' + stderr });
      } else {
        resolve({ ok: true, output: stdout });
      }
    });
  });
}

/** Swap the patched file into the real path, typecheck, then restore. */
export async function tscCheckPatched(
  repoPath: string,
  realFile: string,
  patchedContent: string
): Promise<{ ok: boolean; output: string }> {
  const backup = fs.readFileSync(realFile, 'utf8');
  fs.writeFileSync(realFile, patchedContent, 'utf8');
  try {
    return await tscCheck(repoPath);
  } finally {
    fs.writeFileSync(realFile, backup, 'utf8');
  }
}

export default { tscCheck, tscCheckPatched };
