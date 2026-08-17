import { createHash } from 'crypto';
import { ErrorEvent } from './errorParser';

export function signatureFor(evt: ErrorEvent) {
  // top in-repo frame: parse stack and take first file:line entry
  const firstFrame = (evt.stack || '').split('\n').slice(0, 5).find(l => l.includes('src/') || l.includes('/')) || '';
  const h = createHash('sha256');
  h.update((evt.message || '') + '|' + firstFrame);
  return h.digest('hex').slice(0, 10);
}

export default { signatureFor };
