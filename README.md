# Humanify Frontend

Interactive frontend prototype for Humanify, an enterprise AI workspace that turns repeatable work into reusable team Skills.

## Included views

- Main page and Quick Start actions
- Automated financial-report demo
- Resizable chat and context workspace
- My Dashboard with Token Usage heatmap
- Team Dashboard with people, team, department, and time filters
- Skill Hub with personal Skill management and organization discovery

The prototype uses local mock data. It does not connect to a production AI model, enterprise knowledge base, or real file-generation service.

## Run locally

Node.js 22.13 or newer is required.

```bash
npm install
npm run dev
```

Then open the local address shown in the terminal.

## Validate

```bash
npm run build
npm test
```

Additional documentation:

- `HUMANIFY_PRODUCT_OVERVIEW.md`: detailed product definition, target users, workflow, features, and value proposition
- `HUMANIFY_FRONTEND_SPEC.md`: complete interface and interaction specification
