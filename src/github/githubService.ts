import { Octokit } from '@octokit/rest';
import env from '../config/env';

export class GithubService {
  octokit: Octokit;
  owner: string | undefined;
  repo: string | undefined;
  constructor(token?: string) {
    this.octokit = new Octokit({ auth: token || env.GITHUB_TOKEN });
    this.owner = env.GITHUB_OWNER;
    this.repo = env.GITHUB_REPO;
  }

  async createDraftPR({ branch, title, body }: { branch: string; title: string; body: string }) {
    if (!this.owner || !this.repo) throw new Error('GITHUB_OWNER/REPO not set');
    if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN not set');
    try {
      const resp = await this.octokit.pulls.create({
        owner: this.owner,
        repo: this.repo,
        head: branch,
        base: 'main',
        title,
        body,
        draft: true
      });
      return resp.data.html_url;
    } catch (err: any) {
      const status = err?.status;
      const msg = err?.message || String(err);
      if (status === 403) {
        throw new Error(
          `github_api_error: 403 creating PR. Fine-grained PATs need repo access to ${this.owner}/${this.repo} plus Contents (read/write) and Pull requests (read/write). Original: ${msg}`
        );
      }
      throw new Error(`github_api_error: ${msg}`);
    }
  }

  async createIssue({ title, body, labels }: { title: string; body: string; labels?: string[] }) {
    if (!this.owner || !this.repo) throw new Error('GITHUB_OWNER/REPO not set');
    const resp = await this.octokit.issues.create({ owner: this.owner, repo: this.repo, title, body, labels });
    return resp.data.html_url;
  }
}

export default GithubService;
