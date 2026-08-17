import simpleGit, { SimpleGit } from 'simple-git';

export class GitService {
  git: SimpleGit;
  cwd: string;
  constructor(cwd: string) {
    this.cwd = cwd;
    this.git = simpleGit({ baseDir: cwd });
  }

  async createBranch(branch: string) {
    const branches = await this.git.branchLocal();
    const base = branches.all.includes('main') ? 'main' : 'master';
    await this.git.checkout(base);
    await this.git.checkoutLocalBranch(branch);
  }

  async commitFile(filePath: string, message: string) {
    await this.git.add(filePath);
    await this.git.commit(message);
  }

  async push(branch: string) {
    await this.git.push(['-u', 'origin', branch]);
  }
}

export default GitService;
