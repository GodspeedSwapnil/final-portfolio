# System-First Portfolio

Swapnil Mukherjee's portfolio, built as a live, observable backend system rather than a static
brochure. The visitor should be able to *see* the system running: connection state, request
counts, uptime, and the route that was last served.

**Current phase: 1.** Build only the current phase. Do not start a later phase, or add
scaffolding for one, unless the user asks for it.

## Architecture

```
backend/                 Python + FastAPI
  data/resume.json       Single source of truth for all resume content
  app/main.py            create_app() factory, lifespan, middleware wiring
  app/config.py          Settings, read from environment variables only
  app/resume.py          Pydantic models + loader (invalid JSON fails at startup)
  app/telemetry.py       Telemetry (records + snapshots), ASGI middleware, TelemetryHub (WS fan-out)
  app/store/             Cache / event bus: base.py (interface), memory.py, redis.py
  app/routes/            One module per endpoint group
  tests/                 pytest
frontend/                React + Vite + TypeScript + Tailwind CSS v4 + D3.js
  src/lib/               Framework-free logic (telemetry client, graph builder); unit tested
  src/graph/             D3 force graph; D3 owns the SVG contents, React owns the container
  src/components/        React components
```

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Liveness, and which store is in use. `degraded` if Redis is configured but failing |
| `GET /api/resume` | Contents of `resume.json` |
| `GET /api/metrics` | One telemetry snapshot |
| `WS /ws/telemetry` | The same snapshot, pushed every second and whenever something changes |

## Strict rules

1. **No Docker for local dev.** The backend runs in a plain `.venv` with `uvicorn`, the frontend
   with `npm run dev`. Dockerfiles belong to Phase 4.
2. **Zero external services locally.** All shared state and events go through the `Store`
   interface in `app/store/base.py`. `REDIS_URL` set: Redis. Unset: in-memory. Never import
   `redis` outside `app/store/redis.py`. Both implementations must pass `tests/test_store.py`.
3. **A store failure never breaks a request.** Store implementations raise `StoreError`;
   telemetry catches it and serves last-known values flagged as degraded.
4. **The frontend never waits for the backend.** Resume content is bundled at build time from
   `backend/data/resume.json` and rendered on first paint. The API only refreshes it. No
   loading spinners or blank states for page content; connection state is shown in the
   System Status terminal.
5. **Never invent resume content.** No experience, metrics, dates, links or skills that the user
   did not supply. Change content only in `resume.json`; never hardcode it in components or
   keep a second copy.
6. **Never broadcast visitor input.** Telemetry goes to every visitor, so it carries route
   templates only, never raw paths, query strings, IPs or user agents.
7. **Secrets come from environment variables.** Never commit `.env`. Anything prefixed `VITE_`
   is public.
8. **Tests come with behaviour.** Backend tests, frontend tests and the frontend build must all
   pass before a change is done.

## Design

The page is an oscilloscope screen: dark, high contrast, precise.

- Each project is a **channel** with a fixed trace colour (yellow, cyan, magenta, green). Colour
  means "this project" and nothing else. Technology is neutral; links take their project's colour.
- Red is reserved for "offline". Status is always written in words, never colour alone.
- Archivo for headings and prose; Martian Mono only for machine output (terminal, graph labels).
- Subtle graticule grid. No gradients, glassmorphism, drop shadows or rounded SaaS cards.
- Motion answers a visitor's action or a live state change. Respect `prefers-reduced-motion`.
- Keyboard accessible, visible focus, works at 360px wide.
- Tokens live in `frontend/src/index.css` under `@theme`. Do not scatter hex values.

## Roadmap

- **Phase 1 (current):** Scaffold, `resume.json`, FastAPI core (health, resume, metrics,
  telemetry WebSocket), React frontend with the persistent System Status terminal and the
  interactive D3 force graph of projects and tech stack.
- **Phase 2:** Interactive NIRMAAN blockchain trace demo (rate-limited, cached, with pre-loaded
  sample TRON/ETH traces as fallback). Wandering TabGoblin mascot that reacts to visitor dwell
  time and scroll.
- **Phase 3:** "Ask My Resume" semantic search over lightweight pre-computed embeddings (JSON +
  cosine similarity, no external vector DB). Live GitHub Actions deploy log widget.
- **Phase 4 (V2):** Dockerfiles, GitHub Actions CI/CD, optional Rust `/system/health` easter egg,
  FinPath client-side PDF validator demo.

## Commands

```bash
# Backend, from backend/ (Windows: .venv\Scripts\activate)
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload          # http://127.0.0.1:8000, API docs at /docs
pytest

# Frontend, from frontend/
npm install
npm run dev                            # http://localhost:5173, proxies /api and /ws to :8000
npm test
npm run build                          # type-checks, then builds
```

## Behaviour worth knowing

- `/api/health` is excluded from request counts and last-served route; otherwise a host's uptime
  probe would drown out real traffic.
- "Active visitors" counts open telemetry sockets, so two tabs count as two. Each entry is a lease
  the server renews, so a crashed instance's visitors expire by themselves.
- The hub reads the store only after a change event or the 10 s lease renewal, never per tick or
  per visitor. Hosted Redis bills by command; keep it that way.
- Uptime is per process. With Redis, request count and visitors are shared by all instances and
  the request count survives restarts; in memory they are per process, so run a single worker.
- If `REDIS_URL` is set but unreachable at startup, the app starts on the in-memory store and
  reports itself as degraded until it is restarted.
