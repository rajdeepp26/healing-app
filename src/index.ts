import HealingPipeline from './orchestrator/healingPipeline';
import logger from './logger';

async function main() {
  logger.info('starting healing-app');
  const pipeline = new HealingPipeline();
  pipeline.start();
}

main().catch((err) => {
  logger.error('fatal', { err: (err as Error).message });
  process.exit(1);
});
