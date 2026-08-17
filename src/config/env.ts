import { z } from 'zod';
import * as dotenv from 'dotenv';

dotenv.config();

const schema = z.object({
  ANTHROPIC_API_KEY: z.string().optional(),
  GITHUB_TOKEN: z.string().optional(),
  GITHUB_OWNER: z.string().optional(),
  GITHUB_REPO: z.string().optional(),
  APP1_REPO_PATH: z.string().default('../buggy-app'),
  LOG_FILE_PATH: z.string().default('../buggy-app/logs/app.log'),
  AI_MODEL: z.string().default('haiku-4.5')
});

export const env = schema.parse(process.env);

export default env;
