import AiClient from './AiClient';
import buildGeneratePrompt from './prompts/generatePrompt';

export async function generateFix(context: { errorMessage: string; route: string; filePath: string; lineNumber: number; stackTrace: string; numberedFileContent: string; previousAttemptFeedback?: string; previousDiff?: string }) {
  const prompt = buildGeneratePrompt(context);
  const diff = await AiClient.generateFix(prompt);
  return diff;
}

export default { generateFix };
