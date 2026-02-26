import fs from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export async function pathExists(targetPath) {
  try {
    await fs.access(targetPath, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

export async function ensureDir(targetPath) {
  await fs.mkdir(targetPath, { recursive: true });
}

export async function copyDirectory(sourceDir, targetDir) {
  const sourceStat = await fs.stat(sourceDir);
  if (!sourceStat.isDirectory()) {
    throw new Error(`Template bukan folder: ${sourceDir}`);
  }

  await ensureDir(targetDir);
  const entries = await fs.readdir(sourceDir, { withFileTypes: true });
  const ignoredEntries = new Set(['node_modules', '.git', '.DS_Store']);

  for (const entry of entries) {
    if (ignoredEntries.has(entry.name)) {
      continue;
    }

    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);

    if (entry.isDirectory()) {
      await copyDirectory(sourcePath, targetPath);
      continue;
    }

    if (entry.isSymbolicLink()) {
      const realPath = await fs.readlink(sourcePath);
      await fs.symlink(realPath, targetPath);
      continue;
    }

    await fs.copyFile(sourcePath, targetPath);
  }
}

export function slugify(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function sanitizeAppId(input) {
  const normalized = String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '.')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '');

  if (!normalized.includes('.')) {
    return `com.web2app.${normalized || 'app'}`;
  }

  return normalized;
}

export function deriveAppNameFromUrl(urlValue) {
  try {
    const hostname = new URL(urlValue).hostname.replace(/^www\./, '');
    const tokens = hostname.split('.').filter(Boolean);
    if (!tokens.length) {
      return 'Web2App';
    }

    const name = tokens[0]
      .split(/[-_]/g)
      .map((token) => token.charAt(0).toUpperCase() + token.slice(1))
      .join(' ');

    return name || 'Web2App';
  } catch {
    return 'Web2App';
  }
}

export function deriveProjectId({ projectId, appId, url, appName }) {
  if (projectId) {
    return slugify(projectId);
  }

  if (appId) {
    return slugify(appId.replace(/\./g, '-'));
  }

  if (url) {
    try {
      const hostname = new URL(url).hostname;
      return slugify(hostname.replace(/^www\./, ''));
    } catch {
      // ignore and fallback
    }
  }

  if (appName) {
    return slugify(appName);
  }

  return `web2app-${Date.now()}`;
}

export function escapeSingleQuote(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function writeJson(filePath, payload) {
  await fs.writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

export async function readJson(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  return JSON.parse(raw);
}

export async function runCommand({ command, args = [], cwd, onOutput, env = process.env }) {
  return new Promise((resolve, reject) => {
    const isWindows = process.platform === 'win32';
    const commandLower = typeof command === 'string' ? command.toLowerCase() : '';
    const needsCmdShim =
      isWindows && typeof command === 'string' && /\.(cmd|bat)$/i.test(command);
    const windowsCmdCommands = new Set(['npm', 'npx', 'pnpm', 'yarn']);

    const spawnCommand = needsCmdShim
      ? 'cmd.exe'
      : isWindows && windowsCmdCommands.has(commandLower)
        ? `${command}.cmd`
        : command;
    const spawnArgs = needsCmdShim ? ['/d', '/s', '/c', command, ...args] : args;

    const child = spawn(spawnCommand, spawnArgs, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const emit = (chunk, stream) => {
      if (!chunk || !onOutput) {
        return;
      }

      onOutput({
        stream,
        text: chunk.toString()
      });
    };

    child.stdout.on('data', (chunk) => emit(chunk, 'stdout'));
    child.stderr.on('data', (chunk) => emit(chunk, 'stderr'));

    child.on('error', (error) => {
      reject(error);
    });

    child.on('close', (code) => {
      resolve(code ?? 1);
    });
  });
}
