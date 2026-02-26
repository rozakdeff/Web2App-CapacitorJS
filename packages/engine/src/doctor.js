import { spawn } from 'node:child_process';
import path from 'node:path';
import { TEMPLATE_ROOT } from './constants.js';
import { pathExists } from './utils.js';

function extractJavaMajorVersion(output) {
  const match = String(output || '').match(/version\s+\"(\d+)/i);
  if (!match) {
    return null;
  }

  const major = Number(match[1]);
  return Number.isNaN(major) ? null : major;
}

function runCapture(command, args = [], timeoutMs = 10000) {
  return new Promise((resolve) => {
    const spawnCommand =
      process.platform === 'win32' && ['npm', 'npx'].includes(String(command).toLowerCase())
        ? `${command}.cmd`
        : command;

    const child = spawn(spawnCommand, args, {
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (error) => {
      clearTimeout(timeout);
      resolve({
        ok: false,
        command,
        args,
        output: error.message,
        code: null
      });
    });

    child.on('close', (code) => {
      clearTimeout(timeout);
      const output = (stdout || stderr).trim();

      resolve({
        ok: code === 0 && !timedOut,
        command,
        args,
        output: timedOut ? `${output}\n(check timeout)` : output,
        code
      });
    });
  });
}

async function detectAndroidSdkPath() {
  const env = process.env;
  const home = env.HOME || env.USERPROFILE || '';
  const localAppData =
    env.LOCALAPPDATA ||
    (env.USERPROFILE ? path.join(env.USERPROFILE, 'AppData', 'Local') : '');

  const envSdkPath = env.ANDROID_SDK_ROOT || env.ANDROID_HOME || '';
  const candidates = [
    envSdkPath,
    path.join(home, 'Library', 'Android', 'sdk'),
    path.join(home, 'Android', 'Sdk'),
    localAppData ? path.join(localAppData, 'Android', 'Sdk') : ''
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (await pathExists(candidate)) {
      return {
        path: candidate,
        source: candidate === envSdkPath ? 'env' : 'autodetected'
      };
    }
  }

  return {
    path: '',
    source: 'none'
  };
}

export async function runDoctor() {
  const checks = [];

  checks.push({
    id: 'node',
    label: 'Node.js',
    ...(await runCapture('node', ['--version']))
  });

  const javaCheck = {
    id: 'java',
    label: 'Java',
    ...(await runCapture('java', ['-version']))
  };
  checks.push(javaCheck);

  const javaMajor = extractJavaMajorVersion(javaCheck.output);
  checks.push({
    id: 'java_compat',
    label: 'Java compatibility (recommended 17/21)',
    ok: javaMajor !== null && javaMajor >= 17 && javaMajor <= 21,
    command: 'java',
    args: ['-version'],
    output:
      javaMajor === null
        ? 'Tidak dapat mendeteksi major version Java.'
        : `detected major version: ${javaMajor}`,
    code: javaMajor !== null && javaMajor >= 17 && javaMajor <= 21 ? 0 : 1
  });

  checks.push({
    id: 'javac',
    label: 'Javac',
    ...(await runCapture('javac', ['-version']))
  });

  const sdkInfo = await detectAndroidSdkPath();
  let adbCheck = await runCapture('adb', ['version']);

  if (!adbCheck.ok && sdkInfo.path) {
    const adbPath = path.join(
      sdkInfo.path,
      'platform-tools',
      process.platform === 'win32' ? 'adb.exe' : 'adb'
    );

    if (await pathExists(adbPath)) {
      const directAdbCheck = await runCapture(adbPath, ['version']);
      if (directAdbCheck.ok) {
        adbCheck = {
          ...directAdbCheck,
          output: `${directAdbCheck.output}\n(using ${adbPath})`
        };
      }
    }
  }

  checks.push({
    id: 'adb',
    label: 'Android adb',
    ...adbCheck
  });

  checks.push({
    id: 'cap',
    label: 'Capacitor CLI',
    ...(await runCapture('npm', ['--prefix', TEMPLATE_ROOT, 'exec', 'cap', '--', '--version']))
  });

  checks.push({
    id: 'android_sdk_env',
    label: 'ANDROID_SDK_ROOT/ANDROID_HOME',
    ok: Boolean(sdkInfo.path),
    command: 'env',
    args: ['ANDROID_SDK_ROOT|ANDROID_HOME'],
    output:
      sdkInfo.path
        ? `${sdkInfo.path}${sdkInfo.source === 'autodetected' ? ' (autodetected)' : ''}`
        : 'ANDROID_SDK_ROOT/ANDROID_HOME belum diset dan SDK tidak ditemukan di path default.',
    code: sdkInfo.path ? 0 : 1
  });

  return {
    checkedAt: new Date().toISOString(),
    checks
  };
}
