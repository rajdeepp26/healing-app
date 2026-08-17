import { exec } from 'child_process';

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

export default { tscCheck };
