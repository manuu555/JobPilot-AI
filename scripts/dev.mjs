import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';

function launch(name, prefix, color) {
  const cwd = path.join(rootDir, prefix);
  const child = isWindows
    ? spawn('npm.cmd run dev', {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: true,
        env: { ...process.env, FORCE_COLOR: '1' },
      })
    : spawn('npm', ['run', 'dev'], {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, FORCE_COLOR: '1' },
      });

  const tag = `\x1b[${color}m[${name}]\x1b[0m`;
  child.stdout.on('data', (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line) console.log(`${tag} ${line}`);
    }
  });
  child.stderr.on('data', (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line) console.error(`${tag} ${line}`);
    }
  });
  child.on('exit', (code) => {
    console.log(`${tag} exited with code ${code ?? 0}`);
  });
  return child;
}

const backend = launch('BACKEND', 'backend', '34');
const frontend = launch('FRONTEND', 'frontend', '36');

function shutdown() {
  if (isWindows) {
    if (backend.pid) spawn('taskkill', ['/pid', String(backend.pid), '/f', '/t']);
    if (frontend.pid) spawn('taskkill', ['/pid', String(frontend.pid), '/f', '/t']);
  } else {
    backend.kill('SIGTERM');
    frontend.kill('SIGTERM');
  }
  setTimeout(() => process.exit(0), 300);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
