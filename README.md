# Agent Marketplace

A home service marketplace where a customer describes a problem in natural language, a coordinator agent classifies and routes it to a business agent, and a human fallback handles cases the system can't resolve.

## Quick Start

```bash
# Install dependencies
npm install
cd ui && npm install && cd ..

# Copy env file
cp .env.example .env
# Add your ANTHROPIC_API_KEY to .env (only needed for live LLM mode)

# Run tests (72 tests)
npm test

# Run all 5 scenarios (mock LLM, generates transcripts/)
npm run scenarios

# Start the API server (mock LLM by default)
npm run dev

# In another terminal, start the UI
npm run dev:ui
# Open http://localhost:5173
```

## Scenarios

| # | Scenario | Command | Flow |
|---|----------|---------|------|
| 1 | Happy path | `npm run scenario:happy` | Plumbing leak → classified → available → booked |
| 2 | Wrong category | `npm run scenario:wrong-category` | Electrical → declined → reclassified HVAC → booked |
| 3 | No availability | `npm run scenario:no-availability` | Plumbing → no slots → escalated |
| 4 | Escalation | `npm run scenario:escalation` | Multi-trade emergency → direct escalation |
| 5 | Ambiguous | `npm run scenario:ambiguous` | Ambiguous smell → clarification → plumbing → booked |

Transcripts are saved to `transcripts/<scenario>.json`.

## Live LLM Mode

```bash
# Set your API key
export ANTHROPIC_API_KEY=sk-...

# Run with live LLM
USE_LIVE_LLM=true npm run scenario:happy

# Start API with live LLM
USE_MOCK_LLM=false npm run dev
```

## Architecture

See [docs/design.md](docs/design.md) for the full design document.

The system is built in 7 layers, each depending only on layers below it:

- **Layer 0:** Message protocol with Zod validation
- **Layer 1:** Agent interface + BusinessAgent + HumanEscalationAgent
- **Layer 2:** Agent registry with capability matching
- **Layer 3:** LLM router with Anthropic tool use classification
- **Layer 4:** State machine with SQLite persistence
- **Layer 5:** Coordinator (composes layers 1-4)
- **Layer 6:** Express API + React UI

AGE-65 app-auth verification (date 2026-06-02)
