# API Monitoring Dashboard

A simple API monitoring dashboard project that calculates request latency, error rates, and alert threshold violations.

## Features

- Calculates API error rate as a percentage.
- Calculates average API latency.
- Detects high latency and high error-rate conditions.
- Includes automated tests using Vitest.
- Uses ESLint for code quality checks.
- Runs CI checks through GitHub Actions.

## Setup

Requirements: Node.js 20 or later and npm.

```bash
npm ci
```

Run linting:

```bash
npm run lint
```

Run tests:

```bash
npm test
```

## CI Pipeline

The GitHub Actions workflow runs on pushes and pull requests targeting `main` or `master`.

The pipeline installs dependencies, runs ESLint, and executes automated tests.

A failed lint or test step causes the workflow to fail. This prevents a pull request from passing required CI checks when the code contains errors.

## Design Decisions

- Vitest was chosen for simple and fast JavaScript testing.
- ESLint checks code quality before changes are merged.
- GitHub Actions provides automated CI without requiring a local CI server.
- Latency and error-rate thresholds are configurable inputs to the alert evaluation function.

## Failure Scenario

A test intentionally expects an incorrect error rate. Vitest reports the failed assertion and exits with a non-zero status. GitHub Actions therefore marks the CI job as failed.

## Assumptions

This project demonstrates monitoring calculations and alert evaluation. It does not yet collect live API traffic or send notifications.
