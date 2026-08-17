import Anthropic from '@anthropic-ai/sdk';
import env from '../config/env';

if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY not set in environment');

const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

// Use a real model id by default; the env can override this.
const MODEL = env.AI_MODEL || 'claude-haiku-4-5-20251001';

async function callClaude(prompt: string, maxTokens = 1200): Promise<string> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    temperature: 0,
    messages: [{ role: 'user', content: prompt }]
  });

  // response.content is a union of block types; only TextBlock has `.text`.
  if (!response || !Array.isArray(response.content)) {
    throw new Error(`Unexpected Claude response shape: ${JSON.stringify(response)}`);
  }
  const textBlock = response.content.find(
    (b): b is Anthropic.TextBlock => b.type === 'text'
  );
  if (!textBlock || typeof textBlock.text !== 'string') {
    throw new Error(`Unexpected Claude content blocks: ${JSON.stringify(response.content)}`);
  }
  return stripMarkdownFence(textBlock.text);
}

function stripMarkdownFence(text: string): string {
  const trimmed = text.trim();
  const wrapped = trimmed.match(/^```(?:\w+)?\s*\n([\s\S]*?)\n```$/);
  if (wrapped) return wrapped[1].trim();
  return trimmed.replace(/^```(?:diff|json|patch)?\s*/i, '').replace(/\n```\s*$/, '').trim();
}

function parseJsonObject(text: string): any {
  const cleaned = stripMarkdownFence(text);
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error('no json object');
  }
}

export async function generateFix(prompt: string): Promise<string> {
  return callClaude(prompt, 1200);
}

export async function reviewDiff(
  prompt: string
): Promise<{ approved: boolean; comments: string; riskLevel: string }> {
  const respText = await callClaude(prompt, 500);
  try {
    const parsed = parseJsonObject(respText);
    return {
      approved: !!parsed.approved,
      comments: parsed.comments || '',
      riskLevel: parsed.riskLevel || 'medium'
    };
  } catch {
    return { approved: false, comments: `Unparseable review response: ${respText.slice(0, 500)}`, riskLevel: 'high' };
  }
}

export default { generateFix, reviewDiff };
