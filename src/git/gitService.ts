import simpleGit, { SimpleGit } from 'simple-git';

export class GitService {
  git: SimpleGit;
  cwd: string;
  constructor(cwd: string) {
    this.cwd = cwd;
    this.git = simpleGit({ baseDir: cwd });
  }

  async createBranch(branch: string) {
    await this.git.checkoutLocalBranch(branch);
  }

  async commitAll(message: string) {
    await this.git.add('.');
    await this.git.commit(message);
  }

  async push(branch: string) {
    await this.git.push('origin', branch);
  }
}

export default GitService;
