import { LogWatcher } from '../watcher/logWatcher';
import { parseLine } from '../detector/errorParser';
import { signatureFor } from '../detector/errorSignature';
import runStore from '../state/runStore';
import cursorStore from '../state/cursorStore';
import locator from '../locator/sourceLocator';
import generator from '../ai/generator';
import reviewer from '../ai/reviewer';
import patcher from '../patch/patchApplier';
import validator from '../patch/validator';
import GitService from '../git/gitService';
import GithubService from '../github/githubService';
import env from '../config/env';
import logger from '../logger';
import { RunState, RunRecord } from './types';

export class HealingPipeline {
  watcher: LogWatcher;
  constructor() {
    this.watcher = new LogWatcher(env.LOG_FILE_PATH);
  }

  start() {
    this.watcher.on('line', async (line: string) => {
      const evt = parseLine(line);
      if (!evt) return;
      const sig = signatureFor(evt as any);
      console.log('Detected error event', { signature: sig, message: evt.message, route: evt.route });
      // dedupe
      const existing = runStore.readRun(sig);
      if (existing && (existing.status === RunState.PR_OPENED || existing.status === RunState.FAILED)) {
        logger.info('skip', { signature: sig });
        return;
      }

      const run: RunRecord = {
        signature: sig,
        errorMessage: evt.message,
        route: evt.route,
        firstDetectedAt: new Date().toISOString(),
        status: RunState.DETECTED,
        attempts: 0,
        history: [{ status: RunState.DETECTED, at: new Date().toISOString() }]
      };
      runStore.writeRun(sig, run);

      try {
        // LOCATING
        run.status = RunState.LOCATING;
        run.history.push({ status: run.status, at: new Date().toISOString() });
        runStore.writeRun(sig, run);

        const src = locator.locate(evt.stack || '');
        if (!src) {
          run.status = RunState.FAILED;
          run.failureReason = 'unresolvable_source';
          runStore.writeRun(sig, run);
          return;
        }
        run.locatedFile = src.filePath;
        runStore.writeRun(sig, run);

        // GENERATING
        run.status = RunState.GENERATING;
        run.attempts = (run.attempts || 0) + 1;
        run.history.push({ status: run.status, at: new Date().toISOString() });
        runStore.writeRun(sig, run);

        const diff = await generator.generateFix({
          errorMessage: evt.message || '',
          route: evt.route || '',
          filePath: src.filePath,
          lineNumber: src.line,
          stackTrace: evt.stack || '',
          numberedFileContent: src.snippet
        });
        run.generatedDiff = diff;
        runStore.writeRun(sig, run);

        // VALIDATING (apply to scratch + tsc)
        run.status = RunState.VALIDATING;
        run.history.push({ status: run.status, at: new Date().toISOString() });
        runStore.writeRun(sig, run);

        const applied = patcher.applyDiffToScratch(diff, env.APP1_REPO_PATH);
        const validation = await validator.tscCheck(env.APP1_REPO_PATH);
        if (!validation.ok) {
          // simple retry logic: allow one retry
          if ((run.attempts || 0) < 2) {
            run.attempts = (run.attempts || 0) + 1;
            runStore.writeRun(sig, run);
            // append compiler output to prompt in next generation
            // For PoC: fail fast
            run.status = RunState.FAILED;
            run.failureReason = 'validation_failed';
            runStore.writeRun(sig, run);
            return;
          } else {
            run.status = RunState.FAILED;
            run.failureReason = 'validation_failed_after_retry';
            runStore.writeRun(sig, run);
            return;
          }
        }

        // REVIEW
        run.status = RunState.REVIEWING;
        run.history.push({ status: run.status, at: new Date().toISOString() });
        runStore.writeRun(sig, run);

        const patchedContent = src.fileContent + '\n' + '/* patched via healing-app */';
        const review = await reviewer.reviewDiff({ errorMessage: evt.message || '', route: evt.route || '', unifiedDiff: diff, patchedFileContent: patchedContent });
        run.reviewResult = review;
        runStore.writeRun(sig, run);

        if (!review.approved) {
          run.status = RunState.FAILED;
          run.failureReason = 'review_rejected';
          runStore.writeRun(sig, run);
          return;
        }

        // APPLY to real files
        run.status = RunState.APPLIED;
        run.history.push({ status: run.status, at: new Date().toISOString() });
        runStore.writeRun(sig, run);
        for (const a of applied) {
          patcher.promoteScratchToReal(a.path);
        }

        // COMMIT
        run.status = RunState.COMMITTED;
        run.history.push({ status: run.status, at: new Date().toISOString() });
        runStore.writeRun(sig, run);

        const git = new GitService(env.APP1_REPO_PATH);
        const branch = `fix/${sig}-${Date.now()}`;
        await git.createBranch(branch);
        await git.commitAll(`chore: fix ${sig} - ${evt.message}`);

        // PR
        const gh = new GithubService();
        const prUrl = await gh.createDraftPR({ branch, title: `Draft: fix ${sig}`, body: `Auto-generated draft for ${evt.message}` });
        run.prUrl = prUrl;
        run.status = RunState.PR_OPENED;
        run.history.push({ status: run.status, at: new Date().toISOString() });
        runStore.writeRun(sig, run);
        logger.info('PR opened', { prUrl, signature: sig });
      } catch (err: any) {
        logger.error('pipeline error', { err: err?.message || String(err) });
      }
    });

    this.watcher.start();
    logger.info('healing pipeline started');
  }
}

export default HealingPipeline;
