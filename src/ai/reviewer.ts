import AiClient from './AiClient';
import buildReviewPrompt from './prompts/reviewPrompt';

export async function reviewDiff(context: { errorMessage: string; route: string; unifiedDiff: string; patchedFileContent: string }) {
  const prompt = buildReviewPrompt(context);
  const result = await AiClient.reviewDiff(prompt);
  return result;
}

export default { reviewDiff };
