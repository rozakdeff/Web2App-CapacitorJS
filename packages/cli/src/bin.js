#!/usr/bin/env node

import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import {
  buildWorkspace,
  createWorkspace,
  listArtifacts,
  runDoctor,
  workspaceDirFromProjectId
} from '../../engine/src/index.js';

function printHelp() {
  console.log(`Web2App CLI (MVP)

Perintah:
  init       Buat workspace dari template + config web2app.json
  build      Jalankan install/sync/build dan kumpulkan artefak
  artifacts  Tampilkan daftar artefak workspace
  doctor     Cek environment lokal

Contoh:
  web2app init --wizard
  web2app init --url https://example.com --appName "Example" --appId com.web2app.example
  web2app build --project com-web2app-example
  web2app artifacts --project com-web2app-example
  web2app doctor

Opsi penting:
  --project <id>       Project id workspace
  --workspace <path>   Path workspace langsung
  --force              Timpa workspace jika sudah ada
  --release            Build release
  --type <apk|aab>     Jenis artefak
  --skipInstall        Lewati install dependency
  --packageManager <npm|pnpm|yarn>
  --enable <list>      Aktifkan fitur, dipisah koma (pushFcm,deeplink,downloads)
  --cleartext          Set server.cleartext=true
`);
}

function parseArgv(argv) {
  const parsed = {
    command: argv[0] || 'help',
    flags: {},
    positionals: []
  };

  for (let i = 1; i < argv.length; i += 1) {
    const token = argv[i];

    if (!token.startsWith('--')) {
      parsed.positionals.push(token);
      continue;
    }

    const withoutPrefix = token.slice(2);
    const eqIndex = withoutPrefix.indexOf('=');

    if (eqIndex > -1) {
      const key = withoutPrefix.slice(0, eqIndex);
      const value = withoutPrefix.slice(eqIndex + 1);
      parsed.flags[key] = value;
      continue;
    }

    const key = withoutPrefix;
    const nextToken = argv[i + 1];

    if (nextToken && !nextToken.startsWith('--')) {
      parsed.flags[key] = nextToken;
      i += 1;
    } else {
      parsed.flags[key] = true;
    }
  }

  return parsed;
}

function toBoolean(value) {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['1', 'true', 'yes', 'y'].includes(normalized)) {
      return true;
    }

    if (['0', 'false', 'no', 'n'].includes(normalized)) {
      return false;
    }
  }

  return false;
}

function titleCase(value) {
  return value
    .split(/[\s-_.]+/g)
    .filter(Boolean)
    .map((chunk) => chunk[0].toUpperCase() + chunk.slice(1).toLowerCase())
    .join(' ');
}

function inferDefaultsFromUrl(urlValue) {
  try {
    const url = new URL(/^https?:\/\//i.test(urlValue) ? urlValue : `https://${urlValue}`);
    const host = url.hostname.replace(/^www\./, '');
    const primaryName = host.split('.')[0] || 'web2app';
    const appName = titleCase(primaryName);
    const appId = `com.web2app.${primaryName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'app'}`;
    return { appName, appId };
  } catch {
    return {
      appName: 'Web2App',
      appId: 'com.web2app.app'
    };
  }
}

function parseFeatureConfig(flags) {
  const enabled = String(flags.enable || '')
    .split(',')
    .map((feature) => feature.trim())
    .filter(Boolean);

  return {
    pushFcm: {
      enabled: enabled.includes('pushFcm'),
      googleServicesPath: String(flags.pushGoogleServices || '')
    },
    deeplink: {
      enabled: enabled.includes('deeplink'),
      scheme: String(flags.deeplinkScheme || ''),
      host: String(flags.deeplinkHost || '')
    },
    downloads: {
      enabled: enabled.includes('downloads')
    }
  };
}

function buildConfigFromFlags(flags) {
  const featureConfig = parseFeatureConfig(flags);

  return {
    projectId: flags.project || flags.projectId,
    url: flags.url,
    appName: flags.appName,
    appId: flags.appId,
    server: {
      cleartext: toBoolean(flags.cleartext)
    },
    features: featureConfig,
    build: {
      type: flags.type,
      release: toBoolean(flags.release),
      packageManager: flags.packageManager,
      skipInstall: toBoolean(flags.skipInstall)
    },
    signing: {
      mode: toBoolean(flags.release) ? 'release' : 'debug'
    }
  };
}

async function ask(rl, label, defaultValue = '') {
  const suffix = defaultValue ? ` (${defaultValue})` : '';
  const answer = await rl.question(`${label}${suffix}: `);
  return answer.trim() || defaultValue;
}

async function askYesNo(rl, label, defaultYes = false) {
  const yesNo = defaultYes ? 'Y/n' : 'y/N';
  const answer = (await rl.question(`${label} (${yesNo}): `)).trim().toLowerCase();

  if (!answer) {
    return defaultYes;
  }

  return ['y', 'yes'].includes(answer);
}

async function runWizard(seedFlags) {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout
  });

  try {
    const url = await ask(rl, 'URL website', String(seedFlags.url || ''));
    const inferred = inferDefaultsFromUrl(url);

    const appName = await ask(rl, 'Nama aplikasi', String(seedFlags.appName || inferred.appName));
    const appId = await ask(rl, 'App ID (package name)', String(seedFlags.appId || inferred.appId));
    const cleartext = await askYesNo(rl, 'Enable cleartext (HTTP) jika perlu?', false);

    const enablePush = await askYesNo(rl, 'Aktifkan fitur pushFcm?', false);
    let pushGoogleServices = '';
    if (enablePush) {
      pushGoogleServices = await ask(rl, 'Path google-services.json', '');
    }

    const enableDeeplink = await askYesNo(rl, 'Aktifkan fitur deeplink?', false);
    let deeplinkScheme = '';
    let deeplinkHost = '';
    if (enableDeeplink) {
      deeplinkScheme = await ask(rl, 'Scheme deeplink', 'myapp');
      deeplinkHost = await ask(rl, 'Host deeplink (opsional)', '');
    }

    const enableDownloads = await askYesNo(rl, 'Aktifkan fitur downloads?', false);

    const enableList = [];
    if (enablePush) {
      enableList.push('pushFcm');
    }
    if (enableDeeplink) {
      enableList.push('deeplink');
    }
    if (enableDownloads) {
      enableList.push('downloads');
    }

    return buildConfigFromFlags({
      ...seedFlags,
      url,
      appName,
      appId,
      cleartext,
      enable: enableList.join(','),
      pushGoogleServices,
      deeplinkScheme,
      deeplinkHost
    });
  } finally {
    rl.close();
  }
}

async function handleInit(flags) {
  const hasCoreInputs = flags.url && flags.appName && flags.appId;
  const useWizard = Boolean(flags.wizard) || !hasCoreInputs;

  const config = useWizard ? await runWizard(flags) : buildConfigFromFlags(flags);
  const result = await createWorkspace(config, {
    force: Boolean(flags.force)
  });

  console.log('\nWorkspace berhasil dibuat.');
  console.log(`- projectId  : ${result.projectId}`);
  console.log(`- workspace  : ${result.workspaceDir}`);
  console.log(`- config     : ${result.configPath}`);

  if (result.enabledFeatures.length) {
    console.log(`- features   : ${result.enabledFeatures.join(', ')}`);
  }

  if (result.notes.length) {
    console.log('- notes      :');
    for (const note of result.notes) {
      console.log(`  - ${note}`);
    }
  }

  console.log('\nLangkah berikutnya:');
  console.log(`web2app build --project ${result.projectId}`);
}

async function handleBuild(flags) {
  const projectId = flags.project || flags.projectId;
  const workspaceDir = flags.workspace
    ? path.resolve(String(flags.workspace))
    : projectId
      ? workspaceDirFromProjectId(String(projectId))
      : '';

  if (!workspaceDir) {
    throw new Error('Isi salah satu: --project <id> atau --workspace <path>.');
  }

  const result = await buildWorkspace({
    workspaceDir,
    release: flags.release === undefined ? undefined : toBoolean(flags.release),
    type: flags.type,
    skipInstall: flags.skipInstall === undefined ? undefined : toBoolean(flags.skipInstall),
    packageManager: flags.packageManager
  });

  console.log('\nBuild selesai.');
  console.log(`- workspace  : ${result.workspaceDir}`);
  console.log(`- log        : ${result.buildLogPath}`);
  console.log(`- artifacts  : ${result.artifacts.length}`);

  for (const artifact of result.artifacts) {
    console.log(`  - ${artifact.name} (${artifact.sizeBytes} bytes)`);
    console.log(`    ${artifact.artifactPath}`);
  }
}

async function handleArtifacts(flags) {
  const projectId = flags.project || flags.projectId;
  const workspaceDir = flags.workspace
    ? path.resolve(String(flags.workspace))
    : projectId
      ? workspaceDirFromProjectId(String(projectId))
      : '';

  if (!workspaceDir) {
    throw new Error('Isi salah satu: --project <id> atau --workspace <path>.');
  }

  const artifacts = await listArtifacts(workspaceDir);
  if (!artifacts.length) {
    console.log('Belum ada artefak untuk workspace ini.');
    return;
  }

  console.log(`Artefak (${artifacts.length}):`);
  for (const artifact of artifacts) {
    const sizeInfo = artifact.sizeBytes ? ` (${artifact.sizeBytes} bytes)` : '';
    console.log(`- ${artifact.name}${sizeInfo}`);
    if (artifact.artifactPath) {
      console.log(`  ${artifact.artifactPath}`);
    }
  }
}

async function handleDoctor() {
  const report = await runDoctor();

  console.log(`Doctor report @ ${report.checkedAt}`);
  for (const item of report.checks) {
    const status = item.ok ? 'OK ' : 'FAIL';
    console.log(`- [${status}] ${item.label}`);
    if (item.output) {
      const oneLine = item.output.split('\n')[0];
      console.log(`  ${oneLine}`);
    }
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const { command, flags } = parseArgv(argv);

  if (['help', '--help', '-h', undefined].includes(command)) {
    printHelp();
    return;
  }

  if (command === 'init') {
    await handleInit(flags);
    return;
  }

  if (command === 'build') {
    await handleBuild(flags);
    return;
  }

  if (command === 'artifacts') {
    await handleArtifacts(flags);
    return;
  }

  if (command === 'doctor') {
    await handleDoctor();
    return;
  }

  printHelp();
  throw new Error(`Perintah tidak dikenali: ${command}`);
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
