import { LogWatcher } from '../watcher/logWatcher';
import { parseLine } from '../detector/errorParser';
import { signatureFor } from '../detector/errorSignature';
import runStore from '../state/runStore';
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
      const existing = runStore.readRun(sig);
      if (existing && (existing.status === RunState.PR_OPENED || existing.status === RunState.FAILED)) {
        logger.info('skip', { signature: sig });
        return;
      }

      const run: RunRecord = existing || {
        signature: sig,
        errorMessage: evt.message,
        route: evt.route,
        firstDetectedAt: new Date().toISOString(),
        status: RunState.DETECTED,
        attempts: 0,
        history: [{ status: RunState.DETECTED, at: new Date().toISOString() }]
      };
      run.status = RunState.DETECTED;
      runStore.writeRun(sig, run);

      try {
        run.status = RunState.LOCATING;
        run.history.push({ status: run.status, at: new Date().toISOString() });
        runStore.writeRun(sig, run);

        const src = locator.locate(evt.stack || '');
        if (!src) {
          this.fail(run, 'unresolvable_source');
          return;
        }
        run.locatedFile = src.filePath;
        runStore.writeRun(sig, run);

        let previousAttemptFeedback: string | undefined;
        let previousDiff: string | undefined;
        let patchedContent = '';
        let cleanedDiff = '';

        while (true) {
          run.status = RunState.GENERATING;
          run.attempts = (run.attempts || 0) + 1;
          run.history.push({ status: run.status, at: new Date().toISOString() });
          runStore.writeRun(sig, run);

          cleanedDiff = await generator.generateFix({
            errorMessage: evt.message || '',
            route: evt.route || '',
            filePath: src.filePath,
            lineNumber: src.line,
            stackTrace: evt.stack || '',
            numberedFileContent: src.snippet,
            previousAttemptFeedback,
            previousDiff
          });
          run.generatedDiff = cleanedDiff;
          runStore.writeRun(sig, run);

          try {
            patchedContent = patcher.applyDiffToContent(src.fileContent, cleanedDiff);
          } catch {
            if (run.attempts >= 2) {
              this.fail(run, 'diff_did_not_apply');
              return;
            }
            previousAttemptFeedback =
              'The diff did not apply to the file. Output a valid unified diff whose context lines match the file exactly.';
            previousDiff = cleanedDiff;
            continue;
          }

          run.status = RunState.VALIDATING;
          run.history.push({ status: run.status, at: new Date().toISOString() });
          runStore.writeRun(sig, run);

          const scratch = patcher.writeScratch(src.filePath, patchedContent);
          const validation = await validator.tscCheckPatched(env.APP1_REPO_PATH, src.filePath, patchedContent);
          if (!validation.ok) {
            if (run.attempts >= 2) {
              this.fail(run, 'validation_failed_after_retry', validation.output);
              return;
            }
            previousAttemptFeedback = validation.output;
            previousDiff = cleanedDiff;
            continue;
          }

          run.status = RunState.REVIEWING;
          run.history.push({ status: run.status, at: new Date().toISOString() });
          runStore.writeRun(sig, run);

          const review = await reviewer.reviewDiff({
            errorMessage: evt.message || '',
            route: evt.route || '',
            unifiedDiff: cleanedDiff,
            patchedFileContent: patchedContent
          });
          run.reviewResult = review;
          runStore.writeRun(sig, run);

          if (!review.approved) {
            if (run.attempts >= 2) {
              this.fail(run, 'review_rejected_after_retry', review.comments);
              return;
            }
            previousAttemptFeedback = review.comments;
            previousDiff = cleanedDiff;
            continue;
          }

          run.status = RunState.APPLIED;
          run.history.push({ status: run.status, at: new Date().toISOString() });
          runStore.writeRun(sig, run);
          patcher.promoteScratchToReal(scratch);
          break;
        }

        run.status = RunState.COMMITTED;
        run.history.push({ status: run.status, at: new Date().toISOString() });
        runStore.writeRun(sig, run);

        const git = new GitService(env.APP1_REPO_PATH);
        const branch = `fix/${sig}-${Date.now()}`;
        await git.createBranch(branch);
        await git.commitFile(src.filePath, `chore: fix ${sig} - ${evt.message}`);
        await git.push(branch);

        const gh = new GithubService();
        const prUrl = await gh.createDraftPR({
          branch,
          title: `Draft: fix ${sig}`,
          body: `Auto-generated draft for ${evt.message}\n\n${run.reviewResult?.comments || ''}`
        });
        run.prUrl = prUrl;
        run.status = RunState.PR_OPENED;
        run.history.push({ status: run.status, at: new Date().toISOString() });
        runStore.writeRun(sig, run);
        logger.info('PR opened', { prUrl, signature: sig });
      } catch (err: any) {
        const msg = err?.message || String(err);
        logger.error('pipeline error', { err: msg });
        this.fail(run, msg.includes('github_api_error') ? 'github_api_error' : 'pipeline_error', msg);
      }
    });

    this.watcher.start();
    logger.info('healing pipeline started');
  }

  private fail(run: RunRecord, reason: string, note?: string) {
    run.status = RunState.FAILED;
    run.failureReason = reason;
    run.history.push({ status: run.status, at: new Date().toISOString(), note });
    runStore.writeRun(run.signature, run);
  }
}

export default HealingPipeline;
