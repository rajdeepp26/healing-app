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
    // Create PR as draft from branch to default branch
    const resp = await this.octokit.pulls.create({ owner: this.owner, repo: this.repo, head: branch, base: 'main', title, body, draft: true });
    return resp.data.html_url;
  }

  async createIssue({ title, body, labels }: { title: string; body: string; labels?: string[] }) {
    if (!this.owner || !this.repo) throw new Error('GITHUB_OWNER/REPO not set');
    const resp = await this.octokit.issues.create({ owner: this.owner, repo: this.repo, title, body, labels });
    return resp.data.html_url;
  }
}

export default GithubService;
