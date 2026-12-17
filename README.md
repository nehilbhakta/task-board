# TaskBoard

**Live app: https://nehilbhakta-taskboard.vercel.app**

![TaskBoard demo — dragging a card from Backlog to In Progress](taskboard-demo.gif)

A full-stack, Trello-style task board. I built it to practise owning both sides of a
real product: a FastAPI backend with a proper data model, and a Next.js frontend that
talks to it — drag-and-drop, filtering, and editing included, with no heavy UI library
in the way.

## Features

- Boards, lists, and cards — create, edit, and delete all three
- Drag-and-drop cards between lists (and reorder within a list) via HTML5 drag events
- Card details: description, priority (low / medium / high), due date, and labels
- Search cards by text, and filter by priority or label
- A seeded demo board ("Product Launch") with realistic software-project cards, so the
  app is useful on first run
- **Eight AI/ML features** running locally with scikit-learn (no API key) — see
  [AI/ML features](#aiml-features) below

## AI/ML features

Eight AI features, all running **in-process with scikit-learn** — no external
API key, no network call, small enough for a free-tier dyno. Every suggestion
shows a confidence score and its evidence, and **nothing is applied silently**:
the user clicks a chip to accept, or ignores it. That human-in-the-loop design
is deliberate — and corrections become training data (see below).

| # | Feature | Technique | Where it shows |
|---|---------|-----------|----------------|
| 1 | Auto-label + auto-priority | TF-IDF (word 1–2 grams) → one-vs-rest logistic regression for labels, logistic regression for priority | Chips while typing a new card; "Suggest" in card detail |
| 2 | Semantic search | TF-IDF vectors + cosine similarity over card title/description/labels | AI insights panel, "Search by meaning" |
| 3 | Board assistant | Extractive summarisation + template generation over live board data, behind a provider interface | "Summarise board", "What is at risk?", "Break into subtasks" |
| 4 | Effort prediction | Random forest regressor over card features (text length, labels, priority, checklist size, complexity keywords) | "Estimate effort" in card detail, with range + suggested due date |
| 5 | Duplicate detection | TF-IDF cosine similarity against existing cards, thresholded | Warning while typing a new card title |
| 6 | Assignee recommendation | Similarity-weighted vote over past cards ("who did similar work?") with evidence cards | Chip while typing; "Recommend assignee" in card detail |
| 7 | Workload / bottleneck analytics | Per-list WIP + overdue counts; explainable weighted risk score per card | AI insights panel |
| 8 | Comment sentiment / urgency | TF-IDF + logistic regression (frustrated / blocked / urgent / positive / neutral) + urgency lexicon | Flag pills on comments; flagged-comments list |

### How to talk about it (design decisions)

- **Data**: classifiers train on a small hand-written seed corpus
  (`backend/app/ai/training_data.py`) **plus the board's own cards**, retrained
  per request. Every label/priority/assignee a user sets or corrects becomes a
  new training example — a simple feedback loop that adapts to the team's
  vocabulary. At real scale this becomes a persisted model retrained on a
  schedule from labelled history, with a proper train/validation split.
- **Why TF-IDF + logistic regression, not an LLM**: the tasks are
  classification/retrieval over short text; a linear model is fast, free,
  explainable (evidence terms, probabilities), and runs anywhere. Dense
  embeddings would slot into the same cosine-similarity interface for search /
  duplicates / assignee — the API contract would not change.
- **Evaluation**: `GET /api/ai/model-info` reports holdout accuracy for the
  priority/sentiment classifiers and holdout MAE (hours) for the effort model,
  computed on the seed corpora. Small data, so treat the numbers as indicative;
  the point is the evaluation harness exists. The effort model trains on
  synthetic history with a known generating process; in production it would
  train on completed-card actuals (created → Done timestamps) with the same
  feature pipeline.
- **Assistant honesty**: the assistant is **not** an LLM by default — it is
  extractive summarisation over live board data, and every response names its
  provider (`local-extractive`). Setting `TASKBOARD_LLM_PROVIDER=openai` and
  `OPENAI_API_KEY` plugs an LLM into the same interface, with automatic
  fallback to the local provider on any error. It never claims to be an LLM
  when it is not.
- **Guardrails**: suggestions are overridable, confidence is always shown,
  duplicate/risk flags explain *why* (matched terms, risk factors), and no AI
  endpoint mutates a card.

### AI endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/ai/model-info` | Models, techniques, training sizes, holdout metrics |
| POST | `/api/ai/suggest` | Label + priority suggestion with confidences |
| GET | `/api/boards/{id}/ai/search?q=` | Semantic (TF-IDF cosine) search |
| POST | `/api/ai/duplicates` | Near-duplicate cards for a draft title |
| POST | `/api/ai/predict-effort` | Effort estimate (hours, range, MAE, importances) |
| POST | `/api/ai/recommend-assignee` | Assignee recommendation with evidence cards |
| GET | `/api/boards/{id}/ai/analytics` | Workload, bottleneck, at-risk cards |
| POST | `/api/ai/sentiment` | Comment sentiment / urgency flags |
| GET | `/api/boards/{id}/ai/flagged-comments` | Frustrated/blocked/urgent comments |
| POST | `/api/boards/{id}/ai/assistant` | `summarize` / `risks` / `breakdown` |


## Tech stack

| Layer    | Technology |
|----------|------------|
| Frontend | Next.js 15 (App Router), React 19, TypeScript, custom CSS |
| Backend  | FastAPI, SQLAlchemy, Pydantic |
| Database | SQLite by default, PostgreSQL via `DATABASE_URL` |
| ML       | scikit-learn (TF-IDF, logistic regression, random forest) |
| Tests    | pytest (backend) |

## Project structure

```
task-board/
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI app, CORS, router wiring
│   │   ├── database.py        # Engine/session, DATABASE_URL handling
│   │   ├── models.py          # Board, BoardList, Card
│   │   ├── schemas.py         # Pydantic request/response schemas
│   │   ├── seed.py            # Demo board seed script
│   │   └── routers/
│   │       ├── boards.py      # Board CRUD
│   │       ├── lists.py       # List CRUD
│   │       └── cards.py       # Card CRUD, move, search/filter
│   ├── tests/
│   │   ├── conftest.py        # Isolated test database + TestClient
│   │   └── test_cards.py      # Card CRUD, move, search/filter, validation
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx            # Board list / home
│   │   │   ├── boards/[id]/page.tsx # Board view with columns
│   │   │   ├── layout.tsx
│   │   │   └── globals.css
│   │   ├── components/CardDialog.tsx # Card detail/edit dialog
│   │   └── lib/api.ts              # API client + types (reads NEXT_PUBLIC_API_URL)
│   ├── .env.example
│   └── package.json
└── README.md
```

## How to run

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m app.seed        # optional: creates the demo board
uvicorn app.main:app --reload --port 8000
```

The API runs at `http://localhost:8000`, with interactive docs at
`http://localhost:8000/docs`. To use PostgreSQL instead of SQLite, set
`DATABASE_URL` before starting, e.g. `DATABASE_URL=postgresql://user:pass@localhost/taskboard`.

### Frontend

```bash
cd frontend
npm install
cp .env.example .env.local   # NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev
```

The app runs at `http://localhost:3000`.

### Tests

```bash
cd backend
source .venv/bin/activate
python -m pytest -q
```

## API endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| GET / POST | `/api/boards` | List / create boards |
| GET / PATCH / DELETE | `/api/boards/{id}` | Get / update / delete a board (with lists and cards) |
| POST | `/api/boards/{board_id}/lists` | Create a list on a board |
| PATCH / DELETE | `/api/lists/{id}` | Update / delete a list |
| GET | `/api/boards/{board_id}/cards?q=&priority=&label=` | Search/filter cards on a board |
| POST | `/api/lists/{list_id}/cards` | Create a card in a list |
| GET / PATCH / DELETE | `/api/cards/{id}` | Get / update / delete a card |
| POST | `/api/cards/{id}/move` | Move a card to another list and position (`{list_id, position}`) |

## Live demo

The app is deployed and seeded with the "Product Launch" demo board: https://nehilbhakta-taskboard.vercel.app
