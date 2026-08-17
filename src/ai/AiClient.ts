import env from '../config/env';

async function callAnthropic(prompt: string, maxTokens = 1200): Promise<string> {
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY not set');

  // Try using global fetch (Node 18+). Header uses x-api-key which Anthropic accepts.
  const url = 'https://api.anthropic.com/v1/complete';
  const body = {
    model: env.AI_MODEL || 'haiku-4.5',
    prompt,
    max_tokens_to_sample: maxTokens,
    temperature: 0
  } as any;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Anthropic API error: ${res.status} ${txt}`);
  }

  const data = await res.json();
  // Anthropic responses may include 'completion' or 'completion' inside response
  if (data && typeof data.completion === 'string') return data.completion;
  if (data && data.choices && data.choices[0] && data.choices[0].text) return data.choices[0].text;
  if (data && data.output && data.output[0] && data.output[0].content && data.output[0].content[0]) return data.output[0].content[0].text;
  // fallback to raw JSON
  return JSON.stringify(data);
}

export async function generateFix(prompt: string): Promise<string> {
  // Prefer SDK if available
  try {
    // Dynamic import to avoid hard dependency
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Anthropic = require('@anthropic-ai/sdk');
    if (Anthropic) {
      const client = new Anthropic.Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
      const resp = await client.complete({ model: env.AI_MODEL || 'haiku-4.5', prompt, max_tokens_to_sample: 1200, temperature: 0 });
      if (resp && resp.completion) return resp.completion;
      return JSON.stringify(resp);
    }
  } catch (e) {
    // fall through to HTTP call
  }

  return callAnthropic(prompt, 1200);
}

export async function reviewDiff(prompt: string): Promise<{ approved: boolean; comments: string; riskLevel: string }> {
  // Call Anthropic to get a short JSON reply. We expect the model to return JSON text.
  const respText = await generateFix(prompt);
  try {
    const parsed = JSON.parse(respText);
    return {
      approved: !!parsed.approved,
      comments: parsed.comments || (typeof parsed === 'string' ? parsed : ''),
      riskLevel: parsed.riskLevel || 'medium'
    };
  } catch (err) {
    // If parsing fails, return a conservative reject with the raw text as comments
    return { approved: false, comments: String(respText).slice(0, 2000), riskLevel: 'high' };
  }
}

export default { generateFix, reviewDiff };
