import fs from 'node:fs/promises';
import path from 'node:path';
import {
  CONFIG_FILENAME,
  INTERNAL_DIR,
  TEMPLATE_ROOT,
  WORKSPACES_ROOT
} from './constants.js';
import { normalizeConfig } from './config.js';
import { applyEnabledFeatures } from './features/index.js';
import {
  copyDirectory,
  ensureDir,
  escapeSingleQuote,
  pathExists,
  readJson,
  writeJson
} from './utils.js';

function renderCapacitorConfig(config) {
  const cleartext = Boolean(config.server?.cleartext || config.url.startsWith('http://'));

  return `import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: '${escapeSingleQuote(config.appId)}',
  appName: '${escapeSingleQuote(config.appName)}',
  webDir: 'dist',
  server: {
    url: '${escapeSingleQuote(config.url)}',
    cleartext: ${cleartext}
  }
};

export default config;
`;
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function upsertAndroidString(xmlContent, key, value) {
  const escapedValue = escapeXml(value);
  const regex = new RegExp(`(<string\\s+name="${key}">)([\\s\\S]*?)(</string>)`);
  if (regex.test(xmlContent)) {
    return xmlContent.replace(regex, `$1${escapedValue}$3`);
  }

  if (xmlContent.includes('</resources>')) {
    return xmlContent.replace(
      '</resources>',
      `    <string name="${key}">${escapedValue}</string>\n</resources>`
    );
  }

  return xmlContent;
}

async function findMainActivityFile(javaRootDir) {
  if (!(await pathExists(javaRootDir))) {
    return null;
  }

  const entries = await fs.readdir(javaRootDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(javaRootDir, entry.name);

    if (entry.isDirectory()) {
      const nestedResult = await findMainActivityFile(fullPath);
      if (nestedResult) {
        return nestedResult;
      }
      continue;
    }

    if (entry.isFile() && (entry.name === 'MainActivity.java' || entry.name === 'MainActivity.kt')) {
      return fullPath;
    }
  }

  return null;
}

async function pruneEmptyDirs(startDir, stopDir) {
  let current = startDir;
  const stop = path.resolve(stopDir);

  while (path.resolve(current).startsWith(stop) && path.resolve(current) !== stop) {
    const entries = await fs.readdir(current);
    if (entries.length > 0) {
      break;
    }

    await fs.rmdir(current);
    current = path.dirname(current);
  }
}

async function patchAndroidNativeProject(config, workspaceDir, addNote) {
  const stringsPath = path.join(
    workspaceDir,
    'android',
    'app',
    'src',
    'main',
    'res',
    'values',
    'strings.xml'
  );

  if (await pathExists(stringsPath)) {
    let stringsContent = await fs.readFile(stringsPath, 'utf8');
    stringsContent = upsertAndroidString(stringsContent, 'app_name', config.appName);
    stringsContent = upsertAndroidString(stringsContent, 'title_activity_main', config.appName);
    stringsContent = upsertAndroidString(stringsContent, 'package_name', config.appId);
    stringsContent = upsertAndroidString(stringsContent, 'custom_url_scheme', config.appId);
    await fs.writeFile(stringsPath, stringsContent, 'utf8');
    addNote(`[android] strings.xml dipatch (${path.relative(workspaceDir, stringsPath)})`);
  }

  const androidAppGradle = path.join(workspaceDir, 'android', 'app', 'build.gradle');
  if (await pathExists(androidAppGradle)) {
    let gradleContent = await fs.readFile(androidAppGradle, 'utf8');
    gradleContent = gradleContent.replace(
      /(namespace\s+)(["']).*?\2/,
      `$1"${config.appId}"`
    );
    gradleContent = gradleContent.replace(
      /(applicationId\s+)(["']).*?\2/,
      `$1"${config.appId}"`
    );
    gradleContent = gradleContent.replace(
      /(namespace\s*=\s*)(["']).*?\2/,
      `$1"${config.appId}"`
    );
    gradleContent = gradleContent.replace(
      /(applicationId\s*=\s*)(["']).*?\2/,
      `$1"${config.appId}"`
    );

    await fs.writeFile(androidAppGradle, gradleContent, 'utf8');
    addNote(`[android] build.gradle dipatch (${path.relative(workspaceDir, androidAppGradle)})`);
  }

  const javaRootDir = path.join(workspaceDir, 'android', 'app', 'src', 'main', 'java');
  const mainActivityPath = await findMainActivityFile(javaRootDir);

  if (mainActivityPath) {
    let mainActivityContent = await fs.readFile(mainActivityPath, 'utf8');
    if (mainActivityPath.endsWith('.java')) {
      if (/^package\s+[^;]+;/m.test(mainActivityContent)) {
        mainActivityContent = mainActivityContent.replace(
          /^package\s+[^;]+;/m,
          `package ${config.appId};`
        );
      } else {
        mainActivityContent = `package ${config.appId};\n\n${mainActivityContent}`;
      }
    } else {
      if (/^package\s+[^\n]+/m.test(mainActivityContent)) {
        mainActivityContent = mainActivityContent.replace(
          /^package\s+[^\n]+/m,
          `package ${config.appId}`
        );
      } else {
        mainActivityContent = `package ${config.appId}\n\n${mainActivityContent}`;
      }
    }

    const targetDir = path.join(javaRootDir, ...config.appId.split('.'));
    const targetPath = path.join(targetDir, path.basename(mainActivityPath));

    await ensureDir(targetDir);
    await fs.writeFile(targetPath, mainActivityContent, 'utf8');

    const sourceResolved = path.resolve(mainActivityPath);
    const targetResolved = path.resolve(targetPath);

    if (sourceResolved !== targetResolved) {
      await fs.rm(mainActivityPath, { force: true });
      await pruneEmptyDirs(path.dirname(mainActivityPath), javaRootDir);
    }

    addNote(`[android] MainActivity dipindahkan ke ${path.relative(workspaceDir, targetPath)}`);
  }
}

export function workspaceDirFromProjectId(projectId, workspacesRoot = WORKSPACES_ROOT) {
  return path.join(workspacesRoot, projectId);
}

export async function resolveWorkspacePath({ projectId, workspaceDir } = {}) {
  if (workspaceDir) {
    return path.resolve(workspaceDir);
  }

  if (projectId) {
    return workspaceDirFromProjectId(projectId);
  }

  throw new Error('projectId atau workspaceDir wajib diisi.');
}

export async function readWorkspaceConfig(workspaceDir) {
  const configPath = path.join(workspaceDir, CONFIG_FILENAME);
  if (!(await pathExists(configPath))) {
    throw new Error(`Config workspace tidak ditemukan: ${configPath}`);
  }

  return readJson(configPath);
}

export async function createWorkspace(inputConfig = {}, options = {}) {
  const config = normalizeConfig(inputConfig);
  const projectId = config.projectId;

  const templateDir = options.templateDir ? path.resolve(options.templateDir) : TEMPLATE_ROOT;
  const workspacesRoot = options.workspacesRoot ? path.resolve(options.workspacesRoot) : WORKSPACES_ROOT;

  if (!(await pathExists(templateDir))) {
    throw new Error(
      `Template tidak ditemukan di ${templateDir}. Siapkan template base-capacitor terlebih dahulu.`
    );
  }

  await ensureDir(workspacesRoot);

  const workspaceDir = workspaceDirFromProjectId(projectId, workspacesRoot);
  const workspaceExists = await pathExists(workspaceDir);

  if (workspaceExists && !options.force) {
    throw new Error(
      `Workspace sudah ada: ${workspaceDir}. Gunakan opsi force untuk menimpa.`
    );
  }

  if (workspaceExists && options.force) {
    await fs.rm(workspaceDir, { recursive: true, force: true });
  }

  await copyDirectory(templateDir, workspaceDir);

  const internalDir = path.join(workspaceDir, INTERNAL_DIR);
  await ensureDir(internalDir);

  const notes = [];
  const featureContext = {
    workspaceDir,
    addNote(message) {
      notes.push(message);
    }
  };

  await patchAndroidNativeProject(config, workspaceDir, featureContext.addNote);

  const enabledFeatures = await applyEnabledFeatures(config, featureContext);

  const capacitorConfigPath = path.join(workspaceDir, 'capacitor.config.ts');
  await fs.writeFile(capacitorConfigPath, renderCapacitorConfig(config), 'utf8');

  const projectConfigPath = path.join(workspaceDir, CONFIG_FILENAME);
  await writeJson(projectConfigPath, config);

  if (notes.length) {
    await fs.writeFile(path.join(internalDir, 'feature-notes.txt'), `${notes.join('\n')}\n`, 'utf8');
  }

  await writeJson(path.join(internalDir, 'create-state.json'), {
    createdAt: new Date().toISOString(),
    projectId,
    workspaceDir,
    enabledFeatures,
    notes
  });

  return {
    projectId,
    workspaceDir,
    configPath: projectConfigPath,
    enabledFeatures,
    notes
  };
}
