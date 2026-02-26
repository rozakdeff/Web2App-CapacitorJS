import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  CONFIG_FILENAME,
  INTERNAL_DIR
} from './constants.js';
import {
  ensureDir,
  pathExists,
  runCommand,
  writeJson
} from './utils.js';
import {
  collectArtifacts,
  getArtifactsDir,
  getArtifactsManifestPath
} from './artifacts.js';
import {
  readWorkspaceConfig,
  resolveWorkspacePath
} from './create.js';

function resolveInstallCommand(packageManager) {
  if (packageManager === 'pnpm') {
    return { command: 'pnpm', args: ['install'] };
  }

  if (packageManager === 'yarn') {
    return { command: 'yarn', args: ['install'] };
  }

  return { command: 'npm', args: ['install'] };
}

function resolveGradleTask({ type, release }) {
  if (type === 'aab') {
    return 'bundleRelease';
  }

  return release ? 'assembleRelease' : 'assembleDebug';
}

async function getJavaMajorVersion() {
  return new Promise((resolve) => {
    const child = spawn('java', ['-version'], {
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let output = '';

    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });

    child.on('error', () => {
      resolve(null);
    });

    child.on('close', () => {
      const match = output.match(/version\s+\"(\d+)/i);
      if (!match) {
        resolve(null);
        return;
      }

      const major = Number(match[1]);
      resolve(Number.isNaN(major) ? null : major);
    });
  });
}

async function resolveBuildEnv() {
  const env = { ...process.env };
  const pathSeparator = process.platform === 'win32' ? ';' : ':';
  const home = env.HOME || env.USERPROFILE || '';
  const localAppData =
    env.LOCALAPPDATA ||
    (env.USERPROFILE ? path.join(env.USERPROFILE, 'AppData', 'Local') : '');

  const candidates = [
    env.ANDROID_SDK_ROOT,
    env.ANDROID_HOME,
    path.join(home, 'Library', 'Android', 'sdk'),
    path.join(home, 'Android', 'Sdk'),
    localAppData ? path.join(localAppData, 'Android', 'Sdk') : ''
  ].filter(Boolean);

  let resolvedSdkPath = env.ANDROID_SDK_ROOT || env.ANDROID_HOME || '';
  if (!resolvedSdkPath) {
    for (const candidate of candidates) {
      if (await pathExists(candidate)) {
        resolvedSdkPath = candidate;
        break;
      }
    }
  }

  if (resolvedSdkPath) {
    env.ANDROID_SDK_ROOT = resolvedSdkPath;
    env.ANDROID_HOME = resolvedSdkPath;

    const platformToolsPath = path.join(resolvedSdkPath, 'platform-tools');
    if (await pathExists(platformToolsPath)) {
      const currentPath = env.PATH || '';
      const pathParts = currentPath.split(pathSeparator).filter(Boolean);
      if (!pathParts.includes(platformToolsPath)) {
        env.PATH = `${platformToolsPath}${pathSeparator}${currentPath}`;
      }
    }
  }

  return env;
}

async function runStep({ step, log, cwd, env }) {
  log(`\n==> ${step.name}\n`);
  log(`$ ${step.command} ${step.args.join(' ')}\n`);

  let exitCode;
  try {
    exitCode = await runCommand({
      command: step.command,
      args: step.args,
      cwd,
      env,
      onOutput: ({ text }) => {
        log(text);
      }
    });
  } catch (error) {
    throw new Error(`[${step.name}] gagal dijalankan: ${error.message}`);
  }

  if (exitCode !== 0) {
    throw new Error(`[${step.name}] gagal dengan exit code ${exitCode}.`);
  }
}

export async function buildWorkspace(input = {}) {
  const workspaceDir = await resolveWorkspacePath(input);
  const config = await readWorkspaceConfig(workspaceDir);

  const javaMajor = await getJavaMajorVersion();
  if (javaMajor !== null && (javaMajor < 17 || javaMajor > 21)) {
    throw new Error(
      `Versi Java aktif adalah ${javaMajor}. Build Android untuk template ini direkomendasikan memakai JDK 17 atau 21.`
    );
  }

  const release =
    typeof input.release === 'boolean' ? input.release : Boolean(config.build?.release);
  const type = input.type || config.build?.type || 'apk';
  const packageManager = input.packageManager || config.build?.packageManager || 'npm';
  const skipInstall =
    typeof input.skipInstall === 'boolean'
      ? input.skipInstall
      : Boolean(config.build?.skipInstall);

  const artifactsDir = getArtifactsDir(workspaceDir);
  await ensureDir(artifactsDir);
  const buildEnv = await resolveBuildEnv();

  const buildLogPath = path.join(artifactsDir, 'build-log.txt');
  await fs.writeFile(buildLogPath, '', 'utf8');

  const log = (text) => {
    fs.appendFile(buildLogPath, text, 'utf8').catch(() => {
      // ignore append failure on stream-like logging
    });
  };

  log(`# Build started at ${new Date().toISOString()}\n`);

  const steps = [];
  if (!skipInstall) {
    const installStep = resolveInstallCommand(packageManager);
    steps.push({ name: 'install dependencies', ...installStep, cwd: workspaceDir });
  }

  steps.push({
    name: 'capacitor sync android',
    command: 'npx',
    args: ['--no-install', 'cap', 'sync', 'android'],
    cwd: workspaceDir
  });

  const androidDir = path.join(workspaceDir, 'android');
  const gradleExecName = process.platform === 'win32' ? 'gradlew.bat' : 'gradlew';
  const gradleCommand = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
  const gradleExecPath = path.join(androidDir, gradleExecName);

  if (!(await pathExists(gradleExecPath))) {
    throw new Error(
      `File ${gradleExecName} tidak ditemukan di ${androidDir}. Template android belum siap.`
    );
  }

  steps.push({
    name: 'gradle build',
    command: gradleCommand,
    args: [resolveGradleTask({ type, release })],
    cwd: androidDir
  });

  for (const step of steps) {
    await runStep({ step, log, cwd: step.cwd, env: buildEnv });
  }

  const artifacts = await collectArtifacts(workspaceDir);
  const artifactsManifestPath = getArtifactsManifestPath(workspaceDir);
  await writeJson(artifactsManifestPath, {
    generatedAt: new Date().toISOString(),
    workspaceDir,
    configFile: path.join(workspaceDir, CONFIG_FILENAME),
    build: {
      type,
      release,
      packageManager,
      skipInstall
    },
    buildLogPath,
    artifacts
  });

  const internalDir = path.join(workspaceDir, INTERNAL_DIR);
  await ensureDir(internalDir);
  await writeJson(path.join(internalDir, 'state.json'), {
    updatedAt: new Date().toISOString(),
    status: 'success',
    build: {
      type,
      release,
      packageManager,
      skipInstall
    },
    artifactsCount: artifacts.length
  });

  return {
    workspaceDir,
    artifactsDir,
    buildLogPath,
    artifacts,
    build: {
      type,
      release,
      packageManager,
      skipInstall
    }
  };
}
