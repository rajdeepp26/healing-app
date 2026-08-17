# Healing App (App 2)

App 2 watches `app1/logs/app.log`, detects application errors (those with `stack`), locates the offending file, asks an LLM for a minimal unified diff, validates with `tsc --noEmit`, and opens a draft PR. This repository contains skeleton implementations following the provided tech spec.

Run:

```bash
cd healing-app
npm install
npm run dev
```

Configure `.env` from `.env.example` first.
