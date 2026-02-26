#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const SCRIPT_DIR = path.dirname(SCRIPT_PATH);
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..');
const TEMPLATE_DIR = path.join(ROOT_DIR, 'templates', 'base-capacitor');

function resolveCommand(command) {
  if (process.platform === 'win32' && ['npm', 'npx'].includes(command)) {
    return `${command}.cmd`;
  }

  return command;
}

async function exists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function runStep({ label, command, args, cwd }) {
  console.log(`\n[setup] ${label}`);
  console.log(`[setup] $ ${command} ${args.join(' ')}`);

  await new Promise((resolve, reject) => {
    const child = spawn(resolveCommand(command), args, {
      cwd,
      stdio: 'inherit',
      env: process.env
    });

    child.on('error', (error) => {
      reject(error);
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${label} gagal (exit code ${code ?? 1}).`));
    });
  });
}

async function ensureAndroidTemplate() {
  const gradleWrapperName = process.platform === 'win32' ? 'gradlew.bat' : 'gradlew';
  const gradleWrapperPath = path.join(TEMPLATE_DIR, 'android', gradleWrapperName);
  const appBuildGradlePath = path.join(TEMPLATE_DIR, 'android', 'app', 'build.gradle');

  const ready = (await exists(gradleWrapperPath)) && (await exists(appBuildGradlePath));
  if (ready) {
    console.log('\n[setup] Android template sudah ada, skip `cap add android`.');
    return;
  }

  await runStep({
    label: 'Initialize Android template',
    command: 'npm',
    args: ['exec', 'cap', '--', 'add', 'android'],
    cwd: TEMPLATE_DIR
  });
}

async function main() {
  console.log('[setup] Starting Web2App setup...');

  await runStep({
    label: 'Install root dependencies',
    command: 'npm',
    args: ['install'],
    cwd: ROOT_DIR
  });

  await runStep({
    label: 'Install template dependencies',
    command: 'npm',
    args: ['install'],
    cwd: TEMPLATE_DIR
  });

  await ensureAndroidTemplate();

  await runStep({
    label: 'Run doctor',
    command: 'node',
    args: ['packages/cli/src/bin.js', 'doctor'],
    cwd: ROOT_DIR
  });

  console.log('\n[setup] Done. Lanjutkan dengan `npm run init:wizard`.');
}

main().catch((error) => {
  console.error(`\n[setup] Error: ${error.message}`);
  process.exitCode = 1;
});
