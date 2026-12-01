/**
 * Upload a built API and frontend to cPanel over SFTP, then restart the API.
 *
 * The hosting account has no shell, so this never runs a remote command.
 * Passenger restarts the Node app when tmp/restart.txt changes.
 *
 * Required env:
 *   CPANEL_SSH_KEY   private key, PEM text
 * Optional env:
 *   CPANEL_HOST      default 198.38.92.236
 *   CPANEL_USER      default jerichoschoolac
 */
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import SftpClient from 'ssh2-sftp-client';

const root = process.env.REPO_ROOT || join(fileURLToPath(new URL('.', import.meta.url)), '..');
const apiDist = join(root, 'apps/api/dist');
const apiModules = join(root, 'apps/api/node_modules');
const webDist = join(root, 'apps/frontend/dist');
const home = '/home/jerichoschoolac';
const apiRemote = `${home}/api.jerichoschool.ac.rw/dist`;
const modulesRemote = `${home}/api.jerichoschool.ac.rw/node_modules`;
const webRemote = `${home}/mis.jerichoschool.ac.rw`;
// The class-list importer reads .xls workbooks. These packages are not already
// on the server, and a missing require at boot takes the whole API down.
const sheetPackages = ['xlsx', 'adler-32', 'cfb', 'crc-32', 'codepage', 'ssf', 'frac', 'wmf', 'word'];

function privateKey() {
  const raw = process.env.CPANEL_SSH_KEY ?? '';
  const key = raw.replace(/\\n/g, '\n').trim();
  if (!key.includes('BEGIN')) {
    throw new Error('CPANEL_SSH_KEY is missing. Add the cPanel private key as a GitHub secret.');
  }
  return key.endsWith('\n') ? key : `${key}\n`;
}

function walk(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

async function uploadTree(sftp, localDir, remoteDir) {
  await sftp.mkdir(remoteDir, true);
  for (const file of walk(localDir)) {
    const dest = join(remoteDir, relative(localDir, file)).split('\\').join('/');
    await sftp.mkdir(dest.slice(0, dest.lastIndexOf('/')), true);
    await sftp.fastPut(file, dest);
  }
}

// Old hashed bundles stay on the server forever unless removed. A browser that
// still has the previous index.html keeps showing End of term and End of year.
async function replaceTree(sftp, localDir, remoteDir) {
  await sftp.mkdir(remoteDir, true);
  const keep = new Set(walk(localDir).map((file) => relative(localDir, file).split('\\').join('/')));
  const existing = await sftp.list(remoteDir);
  for (const entry of existing) {
    if (entry.type === 'd') continue;
    if (!keep.has(entry.name)) {
      await sftp.delete(`${remoteDir}/${entry.name}`);
      console.log(`Removed old file ${entry.name}`);
    }
  }
  await uploadTree(sftp, localDir, remoteDir);
}

const sftp = new SftpClient();
await sftp.connect({
  host: process.env.CPANEL_HOST || '198.38.92.236',
  port: 22,
  username: process.env.CPANEL_USER || 'jerichoschoolac',
  privateKey: privateKey(),
  readyTimeout: 20000,
});

try {
  await uploadTree(sftp, apiDist, apiRemote);
  for (const name of sheetPackages) {
    await uploadTree(sftp, join(apiModules, name), `${modulesRemote}/${name}`);
  }
  await sftp.fastPut(join(webDist, 'index.html'), `${webRemote}/index.html`);
  const htaccess = join(webDist, '.htaccess');
  try { await sftp.fastPut(htaccess, `${webRemote}/.htaccess`); } catch { /* no htaccess in this build */ }
  await replaceTree(sftp, join(webDist, 'assets'), `${webRemote}/assets`);
  const roster = (process.env.STAFF_ROSTER ?? '').trim();
  if (roster.startsWith('[')) {
    await sftp.put(Buffer.from(roster), `${home}/api.jerichoschool.ac.rw/staff-roster.json`);
    console.log('Uploaded staff roster');
  }

  // Merge optional AI Ask vars into the API .env without wiping other keys.
  // Prefer explicit env; otherwise read repo Actions variables with GITHUB_TOKEN.
  let nvidiaKey = (process.env.NVIDIA_API_KEY ?? '').trim();
  let model = (process.env.NVIDIA_MODEL ?? '').trim();
  if (!nvidiaKey && process.env.GITHUB_TOKEN && process.env.GITHUB_REPOSITORY) {
    try {
      const headers = {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      };
      const keyRes = await fetch(
        `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/actions/variables/NVIDIA_API_KEY`,
        { headers },
      );
      if (keyRes.ok) {
        const body = await keyRes.json();
        nvidiaKey = String(body?.value ?? '').trim();
      }
      if (!model) {
        const modelRes = await fetch(
          `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/actions/variables/NVIDIA_MODEL`,
          { headers },
        );
        if (modelRes.ok) {
          const body = await modelRes.json();
          model = String(body?.value ?? '').trim();
        }
      }
    } catch (error) {
      console.log(`Could not read NVIDIA Actions variables: ${error instanceof Error ? error.message : error}`);
    }
  }
  if (!model) model = 'nvidia/nemotron-3.5-bolt-e4b';
  if (nvidiaKey) {
    const envRemote = `${home}/api.jerichoschool.ac.rw/.env`;
    let existing = '';
    try { existing = (await sftp.get(envRemote)).toString('utf8'); } catch { /* first write */ }
    const keep = existing
      .split(/\r?\n/)
      .filter((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) return true;
        const key = trimmed.split('=', 1)[0];
        return key !== 'NVIDIA_API_KEY' && key !== 'NVIDIA_API_BASE' && key !== 'NVIDIA_MODEL';
      });
    const base = (process.env.NVIDIA_API_BASE ?? 'https://integrate.api.nvidia.com/v1').trim();
    keep.push(`NVIDIA_API_KEY=${nvidiaKey}`);
    keep.push(`NVIDIA_API_BASE=${base}`);
    keep.push(`NVIDIA_MODEL=${model}`);
    const body = `${keep.filter((line, i, arr) => !(line === '' && arr[i - 1] === '')).join('\n').replace(/\n*$/, '')}\n`;
    await sftp.put(Buffer.from(body), envRemote);
    await sftp.put(Buffer.from(`${nvidiaKey}\n`), `${home}/api.jerichoschool.ac.rw/.nvidia_api_key`);
    console.log('Updated API .env with NVIDIA_API_KEY');
  }

  await sftp.put(
    Buffer.from(`${new Date().toISOString()}\n`),
    `${home}/api.jerichoschool.ac.rw/tmp/restart.txt`,
  );
  console.log('Uploaded API dist, frontend, and restart.txt');
  await new Promise((resolve) => setTimeout(resolve, 20000));
  for (const logPath of [
    `${home}/api.jerichoschool.ac.rw/stderr.log`,
    `${home}/logs/api.jerichoschool.ac.rw.error.log`,
    `${home}/api.jerichoschool.ac.rw/nodejs.log`,
  ]) {
    try {
      const buf = await sftp.get(logPath);
      const lines = buf.toString().trim().split('\n').slice(-30);
      console.log(`--- ${logPath} ---\n${lines.join('\n')}`);
    } catch {
      console.log(`no log at ${logPath}`);
    }
  }
  const statusRemote = `${home}/api.jerichoschool.ac.rw/staff-roster-status.txt`;
  if (roster.startsWith('[')) {
    try { await sftp.delete(statusRemote); } catch { /* no previous status */ }
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      try {
        const buf = await sftp.get(statusRemote);
        const text = buf.toString().trim();
        if (/^created=\d+ updated=\d+ skipped=\d+$/.test(text)) {
          console.log(text);
          break;
        }
      } catch {
        // The API deletes the roster and writes this file after it boots.
      }
    }
  }
} finally {
  await sftp.end();
}
