export type Hunk = {
  oldStart: number;
  oldCount: number;
  lines: string[];
};

export function stripMarkdownFence(text: string): string {
  const trimmed = text.trim();
  const wrapped = trimmed.match(/^```(?:\w+)?\s*\n([\s\S]*?)\n```$/);
  if (wrapped) return wrapped[1].trim();
  return trimmed.replace(/^```(?:diff|json|patch)?\s*/i, '').replace(/\n```\s*$/, '').trim();
}

export function parseHunks(diff: string): Hunk[] {
  const cleaned = stripMarkdownFence(diff);
  const rows = cleaned.split('\n');
  const hunks: Hunk[] = [];
  for (let i = 0; i < rows.length; i++) {
    const m = rows[i].match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (!m) continue;
    const oldStart = parseInt(m[1], 10);
    const oldCount = m[2] !== undefined ? parseInt(m[2], 10) : 1;
    i++;
    const lines: string[] = [];
    while (
      i < rows.length &&
      !rows[i].startsWith('@@') &&
      !rows[i].startsWith('diff ') &&
      !rows[i].startsWith('--- ')
    ) {
      if (!rows[i].startsWith('\\')) lines.push(rows[i]);
      i++;
    }
    i--;
    hunks.push({ oldStart, oldCount, lines });
  }
  return hunks;
}

export function applyUnifiedDiff(original: string, diff: string): string {
  const hunks = parseHunks(diff);
  if (!hunks.length) throw new Error('diff_did_not_apply');

  let result = original.split('\n');
  for (const hunk of [...hunks].reverse()) {
    const oldLines: string[] = [];
    const newLines: string[] = [];
    for (const line of hunk.lines) {
      if (line.startsWith('+')) {
        newLines.push(line.slice(1));
      } else if (line.startsWith('-')) {
        oldLines.push(line.slice(1));
      } else {
        const ctx = line.startsWith(' ') ? line.slice(1) : line;
        oldLines.push(ctx);
        newLines.push(ctx);
      }
    }

    let idx = hunk.oldStart - 1;
    const atHeader = result.slice(idx, idx + oldLines.length).join('\n') === oldLines.join('\n');
    if (!atHeader) {
      idx = indexOfSequence(result, oldLines);
      if (idx < 0) throw new Error('diff_did_not_apply');
    }
    result = [...result.slice(0, idx), ...newLines, ...result.slice(idx + oldLines.length)];
  }
  return result.join('\n');
}

function indexOfSequence(haystack: string[], needle: string[]): number {
  if (!needle.length) return -1;
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return i;
  }
  return -1;
}

export default { parseHunks, applyUnifiedDiff, stripMarkdownFence };
