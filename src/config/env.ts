import { z } from 'zod';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config();

const schema = z.object({
  ANTHROPIC_API_KEY: z.string().optional(),
  GITHUB_TOKEN: z.string().optional(),
  GITHUB_OWNER: z.string().optional(),
  GITHUB_REPO: z.string().optional(),
  APP1_REPO_PATH: z.string().default('../buggy-app'),
  LOG_FILE_PATH: z.string().default('../buggy-app/logs/app.log'),
  // Default to a real Anthropic model identifier suitable for fast generate/review loops.
  AI_MODEL: z.string().default('claude-haiku-4-5-20251001')
});

function resolveFromCwd(p: string) {
  return path.isAbsolute(p) ? p : path.resolve(process.cwd(), p);
}

const parsed = schema.parse(process.env);

export const env = {
  ...parsed,
  APP1_REPO_PATH: resolveFromCwd(parsed.APP1_REPO_PATH),
  LOG_FILE_PATH: resolveFromCwd(parsed.LOG_FILE_PATH)
};

export default env;
