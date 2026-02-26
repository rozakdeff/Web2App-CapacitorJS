import { deriveAppNameFromUrl, deriveProjectId, sanitizeAppId } from './utils.js';

function normalizeUrl(urlValue) {
  const raw = String(urlValue || '').trim();
  if (!raw) {
    throw new Error('Field `url` wajib diisi.');
  }

  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;

  let parsed;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new Error(`URL tidak valid: ${raw}`);
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('URL hanya mendukung protocol http/https.');
  }

  return parsed.toString().replace(/\/$/, '');
}

export function normalizeConfig(input = {}) {
  const url = normalizeUrl(input.url);
  const appName = String(input.appName || deriveAppNameFromUrl(url)).trim() || 'Web2App';
  const appId = sanitizeAppId(input.appId || `com.web2app.${deriveProjectId({ url })}`);
  const projectId = deriveProjectId({
    projectId: input.projectId,
    appId,
    url,
    appName
  });

  const features = {
    pushFcm: {
      enabled: Boolean(input.features?.pushFcm?.enabled),
      googleServicesPath: input.features?.pushFcm?.googleServicesPath
        ? String(input.features.pushFcm.googleServicesPath)
        : ''
    },
    deeplink: {
      enabled: Boolean(input.features?.deeplink?.enabled),
      scheme: String(input.features?.deeplink?.scheme || ''),
      host: String(input.features?.deeplink?.host || '')
    },
    downloads: {
      enabled: Boolean(input.features?.downloads?.enabled)
    }
  };

  const signing = {
    mode: input.signing?.mode === 'release' ? 'release' : 'debug',
    keystorePath: String(input.signing?.keystorePath || ''),
    alias: String(input.signing?.alias || ''),
    storePasswordEnv: String(input.signing?.storePasswordEnv || ''),
    keyPasswordEnv: String(input.signing?.keyPasswordEnv || '')
  };

  const build = {
    type: input.build?.type === 'aab' ? 'aab' : 'apk',
    release: Boolean(input.build?.release),
    packageManager: ['npm', 'pnpm', 'yarn'].includes(input.build?.packageManager)
      ? input.build.packageManager
      : 'npm',
    skipInstall: Boolean(input.build?.skipInstall)
  };

  const server = {
    cleartext: Boolean(input.server?.cleartext)
  };

  return {
    schemaVersion: 1,
    projectId,
    url,
    appName,
    appId,
    features,
    signing,
    build,
    server
  };
}
