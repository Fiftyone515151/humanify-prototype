<div align="center">

<img src="./public/og.png" alt="Humanify — Turn work into reusable capability" width="100%" />

# Humanify

### Turn one-time AI-assisted work into reusable organizational capability.

An enterprise AI workspace that combines company context, human judgment, and reusable workflows so useful work does not disappear when a chat ends.

[![Status: Functional MVP](https://img.shields.io/badge/status-functional_MVP-6C5CE7?style=flat-square)](#current-implementation-status)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)](#technology-stack)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)](#technology-stack)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)](#technology-stack)
[![Human in the Loop](https://img.shields.io/badge/design-human--in--the--loop-2D8CFF?style=flat-square)](#human-in-the-loop-by-design)

[Product](#what-is-humanify) · [Experience](#how-humanify-works) · [Roles](#who-humanify-serves) · [Architecture](#architecture) · [Run locally](#run-locally) · [Documentation](#documentation)

</div>

---

## What is Humanify?

Humanify is an enterprise AI workspace for completing real work with the right organizational context and preserving successful ways of working as reusable **Skills**.

Most AI tools optimize for a single answer. Humanify is designed around a longer organizational learning loop:

```text
request → context → clarification → execution → review → reusable Skill → future reuse
```

It brings five ingredients into one governed workflow:

| Ingredient | What it contributes |
| --- | --- |
| **AI** | Clarification, generation, reflection, and validation |
| **Sources** | Original files and links that ground the work |
| **Knowledge** | Reusable company, client, and project context |
| **Skills** | Versioned methods for repeating successful work |
| **Human judgment** | Approval of important inputs, outputs, and publication decisions |

> **Core idea:** Humanify does not only help someone finish a task. It helps the organization retain what worked.

## Why Humanify?

Enterprise AI adoption often produces isolated chats, private prompt collections, and duplicated effort. Even when the output is useful, the method behind it is rarely captured in a form that another employee can safely reuse.

Humanify addresses four connected problems:

- **Fragmented context** — policies, client history, files, and team standards live in separate systems.
- **Repeated work** — employees independently recreate prompts and workflows that already worked elsewhere.
- **Context-poor generation** — a general model may miss the audience, business constraints, or expected working style.
- **Uncontrolled reuse** — an unreviewed workflow can spread mistakes, bias, or sensitive client details across a company.

Humanify makes context visible, asks people to confirm consequential choices, records the evidence behind reusable knowledge, and keeps generated Skills in a reviewable lifecycle.

## Who Humanify serves

### Employees — complete work without becoming prompt engineers

Employees are the primary users. They can:

- Start internal or client-scoped work in a conversational workspace
- Upload PDFs, Word documents, and spreadsheets
- Confirm objectives, audience, scope, tone, style, and output format
- Use permitted company, account, and project context
- Generate Markdown outputs and structured presentation artifacts
- Review the Sources, Knowledge, and Skills used in a task
- Save a successful process as a personal Skill
- Discover and reuse organization-approved Skills
- Review their own activity and model usage

### Managers and administrators — enable responsible organizational adoption

Authorized administrators can:

- Invite users and manage client or company context
- Review team activity, Skill creation, and usage patterns
- Browse confirmed Knowledge and uploaded Sources
- Identify workflows that may deserve broader adoption
- Govern which reusable capabilities become visible to the organization

Administrative visibility is intended for learning, resource planning, and governance—not employee surveillance.

### Organizations — build a capability library that compounds

At the organization level, Humanify helps teams:

- Preserve valuable working methods
- Reduce repeated effort and improve consistency
- Make institutional knowledge easier to apply
- Separate reusable workflow structure from client-specific facts
- Retain human accountability for AI-supported decisions
- Learn which Skills work across different inputs, people, and contexts

## Core product model

| Concept | Meaning in Humanify |
| --- | --- |
| **Conversation / Task** | A scoped work session containing the request, decisions, context, messages, and outputs |
| **Source** | An original file or link used in a task; the basis for traceability |
| **Knowledge** | Evidence-backed organizational context, scoped to company, account, or project |
| **Skill** | A reusable workflow defining inputs, clarification questions, steps, approval points, output requirements, and quality checks |
| **Skill Version** | An immutable snapshot fixed when a Skill-powered conversation begins |
| **Skill Run** | A recorded execution of a particular Skill Version on a new input |
| **Validation Run** | Evidence that a Skill can generalize beyond the example from which it was created |

Humanify is intentionally **domain-generic**. Financial reporting is included as a demonstration and acceptance case, not as a hard-coded product boundary.

## How Humanify works

```mermaid
flowchart LR
    A["1. Start a task"] --> B["2. Add Sources"]
    B --> C["3. Retrieve permitted context"]
    C --> D["4. Confirm important details"]
    D --> E["5. Generate the deliverable"]
    E --> F["6. Review evidence and output"]
    F --> G["7. Reflect on reusability"]
    G --> H["8. Save and validate a Skill"]
    H --> I["9. Reuse on a new input"]
```

1. **Start a task** — the user explains what they need and selects an internal or client/project scope.
2. **Add Sources** — files and supporting material become part of the task context.
3. **Retrieve context** — Humanify gathers the Knowledge and existing Skills that the user is permitted to access.
4. **Confirm details** — guided questions resolve missing information before execution.
5. **Generate** — the model produces a work output using the confirmed brief and available context.
6. **Review** — the user sees the relevant Sources, Knowledge, and Skills alongside the result.
7. **Finish and reflect** — Humanify identifies evidence-backed Knowledge and Skill candidates.
8. **Approve and validate** — people review candidates and validate reusable workflows on a different input.
9. **Reuse** — future tasks can run against a fixed Skill Version for consistency and traceability.

## Human-in-the-loop by design

Humanify treats human review as part of the product workflow, not as a disclaimer after generation.

### Before execution

The user confirms decisions such as the objective, audience, analysis scope, tone, visual direction, and output format. Humanify may recommend an option from available context, but the user decides.

### After execution

The user reviews the output and decides whether the process is reusable. Generated Knowledge and Skills begin as drafts rather than silently becoming organizational truth.

### Before organization-wide reuse

Reusable Skills should pass source review, sensitive-data removal, human approval, and cross-input validation. This matters because a flawed Skill can scale an incorrect process much further than a flawed one-off answer.

## Product experience

### Conversational workspace

- Prompt composer with file attachments
- Internal-work and client-work scopes
- Guided, selectable clarification questions
- Streaming AI responses rendered as Markdown
- Resizable context panel for Sources, Knowledge, and Skills
- Saved conversations that reopen their own task state
- Finish Task reflection and review workflow

### Skill Hub

- Create a Skill from completed work or from a standalone draft
- Store reusable steps separately from client-specific facts
- Pin a conversation to an immutable Skill Version
- Validate a Skill against a different input
- Manage personal Skills and discover organization-visible Skills
- Export a portable Skill definition

### Dashboards

- Personal model-usage activity and asset history
- Team-level views for authorized administrators
- Employee, team, department, and time filters
- Visibility into Skills, Knowledge, and Sources

### Demonstration workflow

The included financial-report scenario demonstrates the generic loop:

```text
upload report → confirm audience and goal → generate a structured deck
→ save the method as a Skill → validate it with a second report
```

## Architecture

```mermaid
flowchart TB
    UI["Humanify workspace\nReact + Next.js"]
    WORKER["Cloudflare Worker\nvinext runtime + API routes"]
    D1[("Cloudflare D1\nidentity, tasks, Skills, Knowledge, audit")]
    R2[("Cloudflare R2\nprivate source files and artifacts")]
    MODEL["DeepSeek\nclarify, generate, reflect, validate"]

    UI -->|"authenticated requests + CSRF"| WORKER
    WORKER -->|"authorized business state"| D1
    WORKER -->|"source and artifact objects"| R2
    WORKER -->|"trimmed task context"| MODEL
    MODEL -->|"structured or streamed output"| WORKER
    WORKER --> UI
```

The Worker is the public backend boundary. D1 stores business state and authorization relationships; R2 stores private originals and generated artifacts. DeepSeek is optional in local development—without an API key, the application uses deterministic fallback responses for the supported demo flow.

### Technology stack

| Layer | Technology |
| --- | --- |
| Interface | React 19, Next.js 16, TypeScript, Tailwind CSS 4 |
| Cloud runtime | vinext, Vite, Cloudflare Workers |
| Database | Cloudflare D1, Drizzle ORM, SQLite migrations |
| Object storage | Cloudflare R2 |
| AI | DeepSeek fast and reasoning models |
| Validation | Zod contracts, deterministic checks, model-assisted judging |
| Testing | Node test runner, TypeScript tests, rendered-HTML and migration tests |

## Current implementation status

Humanify is a **functional MVP under active development**, not a production-ready release.

### Available in the current codebase

- Email/password and Google OAuth flows, signed sessions, invitations, and onboarding
- Organization, client, project, and conversation authorization boundaries
- Cloudflare D1 persistence and R2-backed source uploads
- PDF, DOCX, and spreadsheet text extraction with upload validation
- DeepSeek clarification, streaming generation, reflection, Skill generation, and validation
- Conversation Finish and human Review flows
- Skill drafts, immutable Skill Versions, Skill Runs, and cross-input validation records
- Model-usage accounting, audit events, idempotency protection, and publishing gates
- Origin checks, CSRF protection, rate limiting, output sanitization, and hardened trusted-ingress handling
- Structured HTML presentation-artifact generation

### Still required for production readiness

- Authorization-first D1 FTS retrieval, source chunking, ranking, and retrieval traces
- Cloudflare Workflows for long-running ingest, Finish, and Skill operations
- Durable retry/checkpoint recovery and stuck-operation reconciliation
- Complete deletion workflows and D1/R2/search-index orphan cleanup
- Authenticated integration tests for write routes and a full golden-path E2E suite
- Real staging/production bindings, migrations, monitoring, recovery points, and release verification

The documents in [`backend-specs/`](./backend-specs/) describe the target production contracts. They are design requirements, not proof that every capability is already implemented.

## Run locally

### Prerequisites

- Node.js **22.13.0 or newer**
- npm
- A DeepSeek API key only if live model behavior is required

### 1. Install dependencies

```bash
git clone https://github.com/Fiftyone515151/humanify-prototype.git
cd humanify-prototype
npm install
```

### 2. Create local configuration

```bash
cp .dev.vars.example .dev.vars
```

The default example enables the local development identity and uses emulated D1/R2 resources. To enable live AI generation, add the key only to the ignored `.dev.vars` file:

```dotenv
APP_ORIGIN=http://localhost:3000
ALLOW_DEV_AUTH=true
DEEPSEEK_API_KEY=your_key_here
```

Never commit `.dev.vars` or expose secret values through client responses or logs.

### 3. Start the application

```bash
npm run dev
```

Open the local address printed in the terminal. The exact port may change if the default is already in use.

## Validation

Run the same core checks before opening a pull request or preparing a release:

```bash
npx tsc --noEmit
npm run lint
npm test
```

`npm test` creates a production build and runs rendered-interface, migration, domain, and security tests. To validate only the build:

```bash
npm run build
```

## Production configuration

### Required release bindings

Local builds intentionally use emulated placeholders. Deployment is blocked if placeholder resource identifiers survive into the built Worker.

```bash
export HUMANIFY_D1_NAME="humanify-production"
export HUMANIFY_D1_ID="<real D1 database UUID>"
export HUMANIFY_R2_BUCKET="humanify-production-files"
export HUMANIFY_APP_ORIGIN="https://humanify.example.com"
```

Apply every numbered migration in [`drizzle/`](./drizzle/) to the target D1 database before first release, then run:

```bash
npm run deploy:dry-run
npm run deploy
```

### Secrets and security-sensitive settings

- Store `DEEPSEEK_API_KEY`, Google OAuth credentials, and `OAI_INGRESS_SECRET` as Worker secrets.
- Set `APP_ORIGIN` to the exact public HTTPS origin; write routes enforce Origin and CSRF checks.
- Never enable `ALLOW_DEV_AUTH` in production.
- OpenAI-proxy identity headers are ignored unless `TRUST_OAI_AUTH_HEADERS=true` and a matching ingress secret are both configured.
- A trusted ingress must overwrite `x-humanify-ingress-secret` and strip client-supplied `oai-*` headers.
- `BOOTSTRAP_ADMIN_EMAIL` must match only the identity authorized to bootstrap the first administrator.

For the complete target deployment and recovery contract, use the [deployment runbook](./backend-specs/12-deployment-and-runbook.md).

## Project structure

```text
Humanify/
├── app/                  # Product interface and API routes
├── backend-specs/        # Target backend requirements and acceptance contracts
├── db/                   # Drizzle schema
├── drizzle/              # Ordered D1 migrations
├── lib/                  # Auth, AI, files, policy, Skills, security, and runtime logic
├── public/               # Brand assets and synthetic demo inputs
├── scripts/              # Deployment configuration checks and demo helpers
├── tests/                # Domain, security, migration, and rendered-interface tests
├── worker/               # Cloudflare Worker entry point
├── HUMANIFY_PRODUCT_OVERVIEW.md
└── HUMANIFY_FRONTEND_SPEC.md
```

## Documentation

| Document | Purpose |
| --- | --- |
| [Product overview](./HUMANIFY_PRODUCT_OVERVIEW.md) | Vision, users, product concepts, workflows, and value proposition |
| [Frontend specification](./HUMANIFY_FRONTEND_SPEC.md) | Interface language, navigation, views, interactions, and demo scope |
| [Backend specification index](./backend-specs/README.md) | Target architecture, contracts, security, reliability, and acceptance criteria |
| [System architecture](./backend-specs/01-system-architecture.md) | Target system boundaries and component responsibilities |
| [Skill lifecycle](./backend-specs/07-skill-lifecycle-and-validation.md) | Creation, versioning, validation, and publishing rules |
| [Security and data governance](./backend-specs/09-security-and-data-governance.md) | Authorization, privacy, prompt boundaries, retention, and audit requirements |
| [Testing and acceptance](./backend-specs/11-testing-and-acceptance.md) | Target test matrix and release acceptance criteria |

## Product principles

1. **People stay accountable.** AI recommends and generates; humans approve consequential decisions.
2. **Context must be authorized.** Company and client information is retrieved only within the user's permitted scope.
3. **Evidence travels with knowledge.** Reusable context should remain traceable to resolvable Sources or messages.
4. **Methods and facts stay separate.** Skills capture reusable workflow structure; client facts remain scoped Knowledge.
5. **Reuse must be earned.** A Skill should be reviewed and tested on a different input before organization-wide publication.
6. **Finance is a case, not the product.** The architecture stays general enough for reports, analysis, briefings, research, and future workflows.

---

<div align="center">

**Humanify helps organizations move from using AI to learning with AI.**

</div>
