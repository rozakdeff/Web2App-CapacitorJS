import fs from 'node:fs/promises';
import path from 'node:path';
import { pathExists } from '../utils.js';

function buildIntentFilterBlock({ scheme, host }) {
  const hostLine = host ? `            <data android:host=\"${host}\" />\n` : '';

  return [
    '            <!-- WEB2APP_DEEPLINK_START -->',
    '            <intent-filter>',
    '                <action android:name="android.intent.action.VIEW" />',
    '                <category android:name="android.intent.category.DEFAULT" />',
    '                <category android:name="android.intent.category.BROWSABLE" />',
    `                <data android:scheme="${scheme}" />`,
    hostLine.trimEnd(),
    '            </intent-filter>',
    '            <!-- WEB2APP_DEEPLINK_END -->'
  ]
    .filter(Boolean)
    .join('\n');
}

function injectIntoMainActivity(manifestContent, block) {
  if (manifestContent.includes('WEB2APP_DEEPLINK_START')) {
    return manifestContent.replace(
      /<!-- WEB2APP_DEEPLINK_START -->[\s\S]*?<!-- WEB2APP_DEEPLINK_END -->/m,
      block
    );
  }

  const marker = 'MainActivity';
  const markerIndex = manifestContent.indexOf(marker);
  if (markerIndex === -1) {
    return null;
  }

  const activityCloseIndex = manifestContent.indexOf('</activity>', markerIndex);
  if (activityCloseIndex === -1) {
    return null;
  }

  return `${manifestContent.slice(0, activityCloseIndex)}\n${block}\n${manifestContent.slice(activityCloseIndex)}`;
}

const deeplinkFeature = {
  id: 'deeplink',

  async validate(config) {
    const cfg = config.features?.deeplink;
    if (!cfg?.enabled) {
      return;
    }

    if (!cfg.scheme) {
      throw new Error('Fitur deeplink aktif, tetapi parameter `scheme` belum diisi.');
    }
  },

  async apply(config, ctx) {
    const cfg = config.features?.deeplink;
    if (!cfg?.enabled) {
      return;
    }

    const manifestPath = path.join(
      ctx.workspaceDir,
      'android',
      'app',
      'src',
      'main',
      'AndroidManifest.xml'
    );

    if (!(await pathExists(manifestPath))) {
      ctx.addNote('[deeplink] AndroidManifest.xml tidak ditemukan. Patch dilewati.');
      return;
    }

    const manifestContent = await fs.readFile(manifestPath, 'utf8');
    const block = buildIntentFilterBlock({
      scheme: cfg.scheme,
      host: cfg.host
    });

    const patched = injectIntoMainActivity(manifestContent, block);
    if (!patched) {
      ctx.addNote('[deeplink] MainActivity tidak ditemukan. Patch otomatis dilewati.');
      return;
    }

    await fs.writeFile(manifestPath, patched, 'utf8');
    ctx.addNote(`[deeplink] Intent filter disisipkan ke ${manifestPath}`);
  }
};

export default deeplinkFeature;
