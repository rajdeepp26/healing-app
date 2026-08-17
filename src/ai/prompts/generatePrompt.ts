export function buildGeneratePrompt(context: {
  errorMessage: string;
  route: string;
  filePath: string;
  lineNumber: number;
  stackTrace: string;
  numberedFileContent: string;
  previousAttemptFeedback?: string;
  previousDiff?: string;
}) {
  const parts = [
    `SYSTEM:
You are a senior Node.js/TypeScript engineer fixing a production bug.
Output ONLY a valid unified diff (git patch format, starting with --- / +++ headers).
Do not include markdown code fences, explanations, or any text outside the diff.
Make the smallest possible change that fixes the root cause. Do not refactor unrelated code.
The @@ hunk headers and context lines MUST match the file contents exactly (names, types, comments).
Preserve existing code style, naming, and types.`,
    `## Error
Message: ${context.errorMessage}
Route: ${context.route}`,
    `## Stack trace (top in-repo frame)
File: ${context.filePath}
Line: ${context.lineNumber}`,
    `## Full stack trace
${context.stackTrace}`,
    `## File contents (${context.filePath}, with line numbers)
${context.numberedFileContent}`
  ];
  if (context.previousAttemptFeedback) {
    parts.push(`## Previous attempt failed
Your previous diff was:
${context.previousDiff || ''}

It failed with this feedback:
${context.previousAttemptFeedback}

Produce a corrected diff that addresses this feedback.`);
  }
  parts.push('Return the unified diff now.');
  return parts.join('\n\n');
}

export default buildGeneratePrompt;
