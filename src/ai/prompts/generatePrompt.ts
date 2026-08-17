export function buildGeneratePrompt(context: { errorMessage: string; route: string; filePath: string; lineNumber: number; stackTrace: string; numberedFileContent: string; previousAttemptFeedback?: string; previousDiff?: string }) {
  const parts = [
    'SYSTEM: You are a senior Node.js/TypeScript engineer fixing a production bug. Return ONLY a unified diff (git patch format).',
    `Error: ${context.errorMessage}`,
    `Route: ${context.route}`,
    `File: ${context.filePath}:${context.lineNumber}`,
    'Stack trace:',
    context.stackTrace,
    'File contents:',
    context.numberedFileContent
  ];
  if (context.previousAttemptFeedback) {
    parts.push('Previous attempt feedback:');
    parts.push(context.previousAttemptFeedback);
    parts.push('Previous diff:');
    parts.push(context.previousDiff || '');
  }
  return parts.join('\n\n');
}

export default buildGeneratePrompt;
