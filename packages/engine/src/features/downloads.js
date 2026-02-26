import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureDir, pathExists } from '../utils.js';

const downloadsFeature = {
  id: 'downloads',

  async validate(config) {
    if (!config.features?.downloads?.enabled) {
      return;
    }
  },

  async apply(config, ctx) {
    if (!config.features?.downloads?.enabled) {
      return;
    }

    const notesDir = path.join(ctx.workspaceDir, '.web2app');
    await ensureDir(notesDir);

    const outputPath = path.join(notesDir, 'downloads-feature.json');
    await fs.writeFile(
      outputPath,
      JSON.stringify(
        {
          enabled: true,
          note: 'Placeholder konfigurasi downloads. Implementasi native bisa ditambah di tahap lanjut.'
        },
        null,
        2
      ) + '\n',
      'utf8'
    );

    const assetsDir = path.join(ctx.workspaceDir, 'android', 'app', 'src', 'main', 'assets');
    if (await pathExists(assetsDir)) {
      const flagFile = path.join(assetsDir, 'web2app-downloads-enabled.txt');
      await fs.writeFile(flagFile, 'downloads feature enabled\n', 'utf8');
    }

    ctx.addNote(`[downloads] Marker konfigurasi ditulis ke ${outputPath}`);
  }
};

export default downloadsFeature;
