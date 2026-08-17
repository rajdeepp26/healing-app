export function buildReviewPrompt(context: { errorMessage: string; route: string; unifiedDiff: string; patchedFileContent: string }) {
  const parts = [
    'SYSTEM: You are an independent senior engineer performing code review. Return ONLY JSON: { "approved": boolean, "comments": string, "riskLevel": "low"|"medium"|"high" }',
    `Error: ${context.errorMessage}`,
    `Route: ${context.route}`,
    'Proposed diff:',
    context.unifiedDiff,
    'Patched file:',
    context.patchedFileContent
  ];
  return parts.join('\n\n');
}

export default buildReviewPrompt;
