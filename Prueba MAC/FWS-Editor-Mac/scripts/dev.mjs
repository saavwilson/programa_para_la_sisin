import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const tscBin = path.join(rootDir, 'node_modules', 'typescript', 'bin', 'tsc');
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const electronExe = require('electron');

function findFreePort(preferredPort = 5195, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => {
      const fallback = net.createServer();
      fallback.unref();
      fallback.on('error', reject);
      fallback.listen(0, host, () => {
        const addr = fallback.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        fallback.close(() => resolve(port));
      });
    });
    server.listen(preferredPort, host, () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : preferredPort;
      server.close(() => resolve(port));
    });
  });
}

function runInitialMainBuild() {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [tscBin, '-p', 'tsconfig.main.json'], {
      cwd: rootDir,
      stdio: 'inherit'
    });
    proc.on('error', reject);
    proc.on('exit', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`tsc main build exited with code ${code}`));
      }
    });
  });
}

async function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for dev server at ${url}`);
}

async function main() {
  await runInitialMainBuild();

  const port = await findFreePort(Number(process.env.VITE_DEV_PORT) || 5195);
  const devUrl = `http://127.0.0.1:${port}`;
  console.log(`[dev] Starting Vite on ${devUrl}`);

  const children = [];
  let shuttingDown = false;

  const shutdown = (exitCode = 0) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    for (const child of children) {
      if (!child.killed) {
        child.kill();
      }
    }
    process.exit(exitCode);
  };

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  const viteProc = spawn(
    process.execPath,
    [viteBin, '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: rootDir,
      stdio: 'inherit',
      env: { ...process.env, VITE_DEV_PORT: String(port) }
    }
  );
  children.push(viteProc);

  const tscWatchProc = spawn(
    process.execPath,
    [tscBin, '-p', 'tsconfig.main.json', '--watch', '--preserveWatchOutput'],
    {
      cwd: rootDir,
      stdio: 'inherit'
    }
  );
  children.push(tscWatchProc);

  viteProc.on('exit', (code) => {
    if (!shuttingDown && code !== 0) {
      console.error(`[dev] Vite exited unexpectedly with code ${code}`);
      shutdown(code ?? 1);
    }
  });

  await waitForServer(devUrl);
  console.log(`[dev] Launching FWS Editor (${electronExe})`);

  const electronEnv = { ...process.env, VITE_DEV_SERVER_URL: devUrl };
  delete electronEnv.ELECTRON_RUN_AS_NODE;

  const electronProc = spawn(electronExe, ['.'], {
    cwd: rootDir,
    stdio: 'inherit',
    env: electronEnv
  });
  children.push(electronProc);

  electronProc.on('exit', (code) => {
    shutdown(code ?? 0);
  });
}

main().catch((err) => {
  console.error('[dev] Failed to start:', err);
  process.exit(1);
});
