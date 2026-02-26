# Contributing

Thanks for contributing to this project.

## Development Setup

1. Clone the repository.
2. Run:

```bash
npm run setup
```

## Minimum Quality Checks

Before opening a PR:

1. Run syntax checks:

```bash
npm run check:syntax
```

2. Run environment checks:

```bash
npm run doctor
```

3. Smoke-test CLI flow:

```bash
npm run init:wizard
```

## PR Scope

1. Keep each PR focused on one topic.
2. Update documentation when behavior/commands change.
3. Do not commit machine-specific files (`local.properties`, `.gradle`, workspace outputs).

## Commit Message Examples

- `feat(engine): patch android native metadata on init`
- `fix(doctor): improve Android SDK autodetection on windows`
