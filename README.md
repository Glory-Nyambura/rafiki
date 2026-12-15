# Rafiki | Personal Health & Safety Companion

This workspace contains a local copy/reconstruction of the currently deployed Rafiki prototype frontend and AppDeploy backend source, plus planned workspaces for machine learning and future device applications.

**Live prototype:** https://rafiki-personal-health-safety-companion-85sh2w.v2.appdeploy.ai/

## Current status
- React + TypeScript + Vite simulator: included.
- Round watch UI, phone companion, event history and synthetic scenarios: included.
- AppDeploy backend routes: included under `backend/`.
- AppDeploy account restoration and sign-in controls: included in the web client. The live AppDeploy page injects `@appdeploy/client`; local Vite runs remain a labelled demonstration.
- Local frontend API adapter: included under `src/services/api.ts`. With no local API server running, the UI uses its built-in simulation fallback.
- Android BLE companion: receives GS77 Heart Rate Service notifications and stores readings in app-private SQLite. Existing `heart_rate_history.json` data is imported and retained.
- Pairing and cloud health-reading route source is present but is not deployed or end-to-end verified. The Android app keeps readings in SQLite and queues uploads; AppDeploy table provisioning and runtime transaction verification are still required before real data sync can be enabled.
- Python ML workspace: scaffold only; no dataset or trained model is included.
- `watch/`: planning placeholder for watch-side software; Android source lives under `android/`.

Simulator readings and emergency actions are simulated. Android can receive physical GS77 heart-rate readings, but those readings are not yet uploaded to the dashboard. The prototype does not call emergency services or send real SMS. Do not use it for medical decisions.

## Requirements
- Node.js 20.19+ or 22.12+ recommended for Vite 8.
- npm.
- Python 3.11+ recommended for the future ML workspace (use a compatible Python version for scientific packages).

## Run the frontend on Ubuntu
```bash
cd ~/Projects/rafiki
node --version
npm --version
npm install
cp -n .env.example .env
npm run dev
```
Open the local URL printed by Vite, normally `http://localhost:5173`.

The dashboard uses `VITE_TIME_ZONE` for calendar dates and displayed times. The default is `Africa/Nairobi`; timestamps remain stored in UTC. Restart Vite or rebuild the Android dashboard after changing this setting.

Build check:
```bash
npm run build
```

The browser UI can run without a local backend because the scenario workflow has a local fallback. Backend status will indicate simulation mode when `/api/health` is unavailable.

## Python ML workspace (not yet implemented)
```bash
cd ~/Projects/rafiki/ml
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Before downloading WESAD or another dataset, inspect its licence and conditions. Do not commit raw datasets to Git unless their licence expressly permits redistribution.

## Git
```bash
git init
git add .
git commit -m "Initial Rafiki prototype workspace"
```
Create a private GitHub repository before pushing. Never commit `.env`, API keys, tokens or real health data.

## AppDeploy deployment notes
The AppDeploy backend imports `@appdeploy/sdk`, which is provided by the managed AppDeploy runtime and is not a normal local npm dependency. Keep backend code in `backend/` and deploy it through AppDeploy's supported deployment workflow. The frontend local adapter uses ordinary `fetch` and can also call the deployed API when configured to use the deployed endpoint. Do not replace the live app until local build and tests pass.

## Project structure
- `src/`: React frontend.
- `backend/`: AppDeploy backend and realtime helpers.
- `ml/`: Python data science and model development workspace.
- `mobile/`: future Android companion application planning.
- `watch/`: future Wear OS application planning.
- `docs/`: architecture, API, privacy/security and roadmap notes.
- `tests/`: prototype test definitions.
