import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const targetArch = process.arch === 'arm64' ? 'arm64' : 'x64';
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

console.log(`Building FWS Editor .dmg for macOS (${targetArch})...`);

const child = spawn(npxCmd, ['electron-builder', '--mac', 'dmg', `--${targetArch}`], {
  cwd: projectRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    CSC_IDENTITY_AUTO_DISCOVERY: 'false'
  }
});

child.on('exit', (code) => {
  if (code !== 0) {
    process.exit(code ?? 1);
  }
  const releaseDir = path.join(projectRoot, 'release');
  if (fs.existsSync(releaseDir)) {
    const dmgs = fs.readdirSync(releaseDir).filter((f) => f.endsWith('.dmg'));
    for (const dmg of dmgs) {
      console.log(`Generated installer: ${path.join(releaseDir, dmg)}`);
    }
  }
  process.exit(0);
});
