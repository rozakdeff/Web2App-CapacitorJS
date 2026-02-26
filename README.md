# Web2App Capacitor Local-first

A local-first CLI tool to wrap website URLs into Android apps (APK/AAB) using Capacitor.

## Overview

This project provides a reusable engine and CLI to:

- Generate Android workspaces from a single Capacitor template
- Patch app identity (`appName`, `appId`) and target website URL
- Apply modular features (push/deeplink/downloads roadmap)
- Build Android artifacts and store logs/artifacts per workspace

## Project Structure

```text
packages/
  engine/
  cli/
  server/        # stage 2 placeholder
  ui/            # stage 2 placeholder
templates/
  base-capacitor/
features/
workspaces/      # generated output (gitignored)
```

## Requirements

- Node.js `>= 20`
- Java JDK `17` or `21` (recommended: `21`)
- Android SDK + `platform-tools`

Important: Java 25 is not supported by the current Gradle/AGP setup in this repository.

## Installation

### Recommended (one command)

```bash
npm run setup
```

The setup script will:

1. Install root dependencies
2. Install template dependencies (`templates/base-capacitor`)
3. Run `cap add android` only if Android template files are missing
4. Run `doctor`

### Manual installation (optional)

```bash
npm install
npm --prefix templates/base-capacitor install
(cd templates/base-capacitor && npm exec cap -- add android)
node packages/cli/src/bin.js doctor
```

## Android SDK Environment

macOS (`bash`/`zsh`):

```bash
export ANDROID_SDK_ROOT="$HOME/Library/Android/sdk"
export ANDROID_HOME="$ANDROID_SDK_ROOT"
export PATH="$ANDROID_SDK_ROOT/platform-tools:$PATH"
```

Linux (`bash`/`zsh`):

```bash
export ANDROID_SDK_ROOT="$HOME/Android/Sdk"
export ANDROID_HOME="$ANDROID_SDK_ROOT"
export PATH="$ANDROID_SDK_ROOT/platform-tools:$PATH"
```

Windows PowerShell:

```powershell
$env:ANDROID_SDK_ROOT="$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_HOME="$env:ANDROID_SDK_ROOT"
$env:Path="$env:ANDROID_SDK_ROOT\platform-tools;$env:Path"
```

## Usage

### 1. Create a project (interactive)

```bash
npm run init:wizard
```

### 2. Build APK

```bash
node packages/cli/src/bin.js build --project <projectId>
```

### 3. List artifacts

```bash
node packages/cli/src/bin.js artifacts --project <projectId>
```

### Non-interactive example

```bash
node packages/cli/src/bin.js init \
  --url https://example.com \
  --appName "Example App" \
  --appId com.web2app.example
```

## CLI Commands

- `init`: create workspace + write `web2app.json`
- `build`: install/sync/build and collect artifacts
- `artifacts`: show build outputs
- `doctor`: check local environment and compatibility

## Troubleshooting

- `Java compatibility FAIL`: switch to JDK 17/21
- `Missing appId` / `Could not find android platform`: initialize Android template in `templates/base-capacitor`
- `adb not found`: set Android SDK env or install `platform-tools`
- App name still old: recreate workspace with `--force`

## Open Source Policies

- License: [LICENSE](LICENSE)
- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md)
- Security policy: [SECURITY.md](SECURITY.md)
- Code of Conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- Acceptable Use: [ACCEPTABLE_USE.md](ACCEPTABLE_USE.md)
- Disclaimer: [DISCLAIMER.md](DISCLAIMER.md)
