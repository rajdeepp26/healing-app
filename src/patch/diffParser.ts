// Very small diff parser with limited support — extracts target file and added lines for PoC
export type Hunk = { file: string; additions: string[] };

export function parseUnifiedDiff(diff: string): Hunk[] {
  const lines = diff.split('\n');
  const hunks: Hunk[] = [];
  let current: Hunk | null = null;
  for (const line of lines) {
    if (line.startsWith('+++')) {
      const file = line.replace('+++ ', '').trim();
      current = { file: file.replace('b/', ''), additions: [] };
      hunks.push(current);
    } else if (line.startsWith('+') && !line.startsWith('+++')) {
      if (current) current.additions.push(line.slice(1));
    }
  }
  return hunks;
}

export default { parseUnifiedDiff };
