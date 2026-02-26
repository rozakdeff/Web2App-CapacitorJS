# Base Capacitor Template

This folder is the template copied into `workspaces/<projectId>`.

Before running Android builds, initialize the template once:

1. Go to template directory:

```bash
cd templates/base-capacitor
```

2. Install dependencies:

```bash
npm install
```

3. Add Android platform:

```bash
npm exec cap -- add android
```

After setup, this template should contain:

- Full `android/` project (`gradlew`, `app/`, `build.gradle`, etc.)
- `package.json` with `@capacitor/*` dependencies
- `capacitor.config.ts`
