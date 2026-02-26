import fs from 'node:fs/promises';
import path from 'node:path';
import { pathExists, readJson } from './utils.js';

const CANDIDATE_ARTIFACTS = [
  {
    name: 'app-debug.apk',
    sourcePath: path.join('android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
  },
  {
    name: 'app-release.apk',
    sourcePath: path.join('android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk')
  },
  {
    name: 'app-release.aab',
    sourcePath: path.join('android', 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab')
  }
];

export function getArtifactsDir(workspaceDir) {
  return path.join(workspaceDir, 'artifacts');
}

export function getArtifactsManifestPath(workspaceDir) {
  return path.join(getArtifactsDir(workspaceDir), 'artifacts.json');
}

export async function collectArtifacts(workspaceDir) {
  const artifactsDir = getArtifactsDir(workspaceDir);
  await fs.mkdir(artifactsDir, { recursive: true });

  const foundArtifacts = [];

  for (const candidate of CANDIDATE_ARTIFACTS) {
    const sourceAbsolutePath = path.join(workspaceDir, candidate.sourcePath);
    if (!(await pathExists(sourceAbsolutePath))) {
      continue;
    }

    const destinationAbsolutePath = path.join(artifactsDir, candidate.name);
    await fs.copyFile(sourceAbsolutePath, destinationAbsolutePath);

    const stat = await fs.stat(destinationAbsolutePath);
    foundArtifacts.push({
      name: candidate.name,
      sourcePath: sourceAbsolutePath,
      artifactPath: destinationAbsolutePath,
      sizeBytes: stat.size,
      copiedAt: new Date().toISOString()
    });
  }

  return foundArtifacts;
}

export async function listArtifacts(workspaceDir) {
  const artifactsManifestPath = getArtifactsManifestPath(workspaceDir);
  if (await pathExists(artifactsManifestPath)) {
    const manifest = await readJson(artifactsManifestPath);
    return manifest.artifacts || [];
  }

  const artifactsDir = getArtifactsDir(workspaceDir);
  if (!(await pathExists(artifactsDir))) {
    return [];
  }

  const files = await fs.readdir(artifactsDir, { withFileTypes: true });
  const result = [];

  for (const file of files) {
    if (!file.isFile()) {
      continue;
    }

    const absolutePath = path.join(artifactsDir, file.name);
    const stat = await fs.stat(absolutePath);
    result.push({
      name: file.name,
      artifactPath: absolutePath,
      sizeBytes: stat.size
    });
  }

  return result;
}
