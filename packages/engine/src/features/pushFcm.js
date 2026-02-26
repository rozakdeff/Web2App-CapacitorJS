import fs from 'node:fs/promises';
import path from 'node:path';
import { pathExists } from '../utils.js';

const pushFcmFeature = {
  id: 'pushFcm',

  async validate(config) {
    const cfg = config.features?.pushFcm;
    if (!cfg?.enabled) {
      return;
    }

    if (!cfg.googleServicesPath) {
      throw new Error('Fitur pushFcm aktif, tetapi googleServicesPath belum diisi.');
    }

    if (!(await pathExists(cfg.googleServicesPath))) {
      throw new Error(`File google-services.json tidak ditemukan: ${cfg.googleServicesPath}`);
    }
  },

  async apply(config, ctx) {
    const cfg = config.features?.pushFcm;
    if (!cfg?.enabled) {
      return;
    }

    const androidAppDir = path.join(ctx.workspaceDir, 'android', 'app');
    if (!(await pathExists(androidAppDir))) {
      ctx.addNote('[pushFcm] Folder android/app belum tersedia. Copy file dilewati.');
      return;
    }

    const destinationPath = path.join(androidAppDir, 'google-services.json');
    await fs.copyFile(cfg.googleServicesPath, destinationPath);
    ctx.addNote(`[pushFcm] google-services.json disalin ke ${destinationPath}`);
  }
};

export default pushFcmFeature;
