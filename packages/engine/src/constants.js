import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE_ENTRY = fileURLToPath(import.meta.url);
const ENGINE_DIR = path.dirname(ENGINE_ENTRY);

export const REPO_ROOT = path.resolve(ENGINE_DIR, '../../..');
export const WORKSPACES_ROOT = path.join(REPO_ROOT, 'workspaces');
export const TEMPLATE_ROOT = path.join(REPO_ROOT, 'templates', 'base-capacitor');
export const CONFIG_FILENAME = 'web2app.json';
export const INTERNAL_DIR = '.web2app';
