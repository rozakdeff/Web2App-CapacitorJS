import pushFcmFeature from './pushFcm.js';
import deeplinkFeature from './deeplink.js';
import downloadsFeature from './downloads.js';

const featureModules = [pushFcmFeature, deeplinkFeature, downloadsFeature];
const registry = new Map(featureModules.map((module) => [module.id, module]));

export function getFeatureRegistry() {
  return registry;
}

export function getEnabledFeatureIds(config) {
  return Object.entries(config.features || {})
    .filter(([, featureConfig]) => featureConfig?.enabled)
    .map(([featureId]) => featureId);
}

export async function applyEnabledFeatures(config, ctx) {
  const enabledFeatureIds = getEnabledFeatureIds(config);

  for (const featureId of enabledFeatureIds) {
    const module = registry.get(featureId);
    if (!module) {
      ctx.addNote(`[feature] Modul '${featureId}' belum terdaftar. Dilewati.`);
      continue;
    }

    await module.validate(config, ctx);
    await module.apply(config, ctx);

    if (typeof module.postApply === 'function') {
      await module.postApply(config, ctx);
    }
  }

  return enabledFeatureIds;
}
