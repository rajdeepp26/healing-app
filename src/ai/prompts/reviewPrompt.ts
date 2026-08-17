export function buildReviewPrompt(context: {
  errorMessage: string;
  route: string;
  unifiedDiff: string;
  patchedFileContent: string;
}) {
  return [
    `SYSTEM:
You are an independent senior engineer performing code review on an automated bug-fix patch.
You did not write this fix. Be skeptical.
Respond with ONLY a JSON object matching this shape, no markdown, no other text:
{ "approved": boolean, "comments": string, "riskLevel": "low" | "medium" | "high" }`,
    `## Original error being fixed
Message: ${context.errorMessage}
Route: ${context.route}`,
    `## Proposed diff
${context.unifiedDiff}`,
    `## Resulting file content after applying the diff
${context.patchedFileContent}`,
    `Evaluate:
1. Does this diff plausibly fix the root cause (not just suppress the symptom)?
2. Is the change minimal and scoped to the bug, with no unrelated edits?
3. Does it introduce any obvious new defect?

Return your JSON verdict now.`
  ].join('\n\n');
}

export default buildReviewPrompt;
