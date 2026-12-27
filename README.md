# final-portfolio

Swapnil Mukherjee's portfolio, built as a live, observable backend system.

FastAPI serves the resume data and streams its own telemetry over a WebSocket. A React and D3.js
frontend shows both, and still works when the backend is asleep. No Docker, database or Redis is
needed to run it locally.

## Run it

Needs Python 3.11+ and Node 22.12+. Use two terminals.

```bash
# 1. Backend: http://127.0.0.1:8000
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload

# 2. Frontend: http://localhost:5173
cd frontend
npm install
npm run dev
```

## Check it

```bash
cd backend && pytest
cd frontend && npm test && npm run build
```

Optional settings are described in `backend/.env.example` and `frontend/.env.example`.
Architecture, project rules and the roadmap are in [CLAUDE.md](CLAUDE.md).
