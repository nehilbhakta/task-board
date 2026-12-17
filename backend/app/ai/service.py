"""Local AI/ML service for TaskBoard.

Everything here runs in-process with scikit-learn — no external API key,
no network call, small enough for a free-tier dyno:

- Auto-label / auto-priority / comment sentiment:
  TF-IDF (word 1-2 grams) + Logistic Regression classifiers, retrained
  per request on the seed corpus plus the board's own cards, so user
  corrections become training data (human-in-the-loop).
- Semantic search / duplicate detection / assignee recommendation:
  TF-IDF vectors + cosine similarity (lexical-semantic; the interface
  is the same one dense embeddings would plug into).
- Effort prediction: Random Forest regressor over card features,
  trained on synthetic history with a known generating process.
- Board assistant: extractive summarisation + template generation over
  live board data behind a provider interface. If TASKBOARD_LLM_PROVIDER
  and an API key are configured it calls that LLM and falls back to the
  local provider on any error. It never claims to be an LLM when it
  is not — the response always names the provider that answered.
"""

from __future__ import annotations

import os
import re
from collections import Counter, defaultdict
from datetime import date

import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, mean_absolute_error
from sklearn.model_selection import train_test_split
from sklearn.multiclass import OneVsRestClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import MultiLabelBinarizer

from .training_data import (
    COMPLEXITY_KEYWORDS,
    LABEL_EXAMPLES,
    PRIORITY_EXAMPLES,
    SENTIMENT_EXAMPLES,
)

TOKEN_RE = re.compile(r"[a-z0-9]+")
STOP = {"the", "a", "an", "to", "for", "of", "on", "in", "and", "is", "it", "this", "that", "with"}


def _tokens(text: str) -> list[str]:
    return [t for t in TOKEN_RE.findall(text.lower()) if t not in STOP and len(t) > 2]


def _card_text(card) -> str:
    labels = getattr(card, "labels", "") or ""
    # Title repeated = simple field weighting (titles carry the signal).
    return f"{card.title}. {card.title}. {card.description or ''} {labels.replace(',', ' ')}".strip()


def _tfidf() -> TfidfVectorizer:
    return TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1)


def _logreg() -> LogisticRegression:
    try:
        return LogisticRegression(max_iter=1000, alpha=0.125, class_weight="balanced")
    except TypeError:  # older sklearn without alpha
        return LogisticRegression(max_iter=1000, C=8.0, class_weight="balanced")


# --------------------------------------------------------------------------
# 1. Auto-label + auto-priority
# --------------------------------------------------------------------------

def suggest_labels_priority(text: str, board_cards: list) -> dict:
    """Multi-label + priority suggestion with calibrated-ish confidences.

    Training set = seed corpus + this board's labelled cards, so the
    model adapts to the team's own vocabulary as they correct it.
    """
    label_texts = [t for t, _ in LABEL_EXAMPLES]
    label_sets = [labels for _, labels in LABEL_EXAMPLES]
    prio_texts = [t for t, _ in PRIORITY_EXAMPLES]
    prio_labels = [p for _, p in PRIORITY_EXAMPLES]
    for card in board_cards:
        labels = [l.strip() for l in (card.labels or "").split(",") if l.strip()]
        if labels:
            label_texts.append(_card_text(card))
            label_sets.append(labels)
        if card.priority in {"low", "medium", "high"}:
            prio_texts.append(_card_text(card))
            prio_labels.append(card.priority)

    mlb = MultiLabelBinarizer()
    y = mlb.fit_transform(label_sets)
    label_model = Pipeline([("tfidf", _tfidf()), ("clf", OneVsRestClassifier(_logreg()))])
    label_model.fit(label_texts, y)
    probas = label_model.predict_proba([text])
    # OneVsRest predict_proba returns a list of per-class arrays in newer
    # sklearn, or a 2-D array; normalise both shapes.
    if isinstance(probas, list):
        scores = np.array([p[0][-1] if p.shape[1] > 1 else p[0][0] for p in probas])
    else:
        scores = np.asarray(probas)[0]
    ranked = sorted(zip(mlb.classes_, scores), key=lambda kv: -kv[1])
    labels_out = [
        {"label": str(label), "confidence": round(float(score), 3)}
        for label, score in ranked if score >= 0.25
    ][:4]
    if not labels_out and ranked:
        label, score = ranked[0]
        labels_out = [{"label": str(label), "confidence": round(float(score), 3)}]

    prio_model = Pipeline([("tfidf", _tfidf()), ("clf", _logreg())])
    prio_model.fit(prio_texts, prio_labels)
    prio_proba = prio_model.predict_proba([text])[0]
    distribution = {
        str(cls): round(float(p), 3)
        for cls, p in sorted(zip(prio_model.classes_, prio_proba), key=lambda kv: -kv[1])
    }
    best = max(distribution, key=distribution.get)
    return {
        "labels": labels_out,
        "priority": {"value": best, "confidence": distribution[best], "distribution": distribution},
        "evidence_terms": _evidence_terms(text, label_texts),
        "training_examples": len(label_texts),
        "model": "tfidf+logistic-regression (one-vs-rest for labels)",
    }


def _evidence_terms(text: str, corpus: list[str]) -> list[str]:
    vocab = Counter(tok for doc in corpus for tok in set(_tokens(doc)))
    return [tok for tok in dict.fromkeys(_tokens(text)) if vocab.get(tok, 0) >= 2][:6]


# --------------------------------------------------------------------------
# 2 + 5 + 6. TF-IDF cosine: semantic search, duplicates, assignee
# --------------------------------------------------------------------------

def _similarity(query: str, docs: list[str]) -> tuple[np.ndarray, TfidfVectorizer]:
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)
    matrix = vectorizer.fit_transform([query] + docs)
    sims = (matrix[0] @ matrix[1:].T).toarray()[0]
    return sims, vectorizer


def semantic_search(query: str, cards: list, limit: int = 8) -> list[dict]:
    if not cards or not query.strip():
        return []
    sims, _ = _similarity(query, [_card_text(c) for c in cards])
    query_terms = set(_tokens(query))
    results = []
    for card, score in sorted(zip(cards, sims), key=lambda kv: -kv[1]):
        if score <= 0.02:
            continue
        results.append({
            "card_id": card.id,
            "title": card.title,
            "score": round(float(score), 3),
            "matched_terms": sorted(query_terms & set(_tokens(_card_text(card)))),
        })
        if len(results) >= limit:
            break
    return results


def find_duplicates(title: str, description: str, cards: list, exclude_id: int | None = None) -> list[dict]:
    candidates = [c for c in cards if c.id != exclude_id and not c.archived]
    if not candidates:
        return []
    sims, _ = _similarity(f"{title}. {description}", [_card_text(c) for c in candidates])
    out = []
    for card, score in sorted(zip(candidates, sims), key=lambda kv: -kv[1]):
        if score < 0.22:
            continue
        out.append({
            "card_id": card.id,
            "title": card.title,
            "similarity": round(float(score), 3),
            "likely_duplicate": bool(score >= 0.45),
        })
    return out[:5]


def recommend_assignee(text: str, cards: list) -> dict:
    """Similarity-weighted vote over past cards: who did similar work?"""
    assigned = [c for c in cards if (c.assignee or "").strip()]
    if not assigned:
        return {"recommendations": [], "evidence": [], "model": "tfidf-cosine weighted vote"}
    sims, _ = _similarity(text, [_card_text(c) for c in assigned])
    votes: dict[str, float] = defaultdict(float)
    evidence = []
    for card, score in sorted(zip(assigned, sims), key=lambda kv: -kv[1]):
        if score <= 0.02:
            continue
        votes[card.assignee.strip()] += float(score)
        if len(evidence) < 3:
            evidence.append({
                "card_id": card.id, "title": card.title,
                "assignee": card.assignee.strip(), "similarity": round(float(score), 3),
            })
    total = sum(votes.values()) or 1.0
    recommendations = [
        {"assignee": name, "confidence": round(score / total, 3)}
        for name, score in sorted(votes.items(), key=lambda kv: -kv[1])
    ][:3]
    return {"recommendations": recommendations, "evidence": evidence,
            "model": "tfidf-cosine weighted vote over past cards"}


# --------------------------------------------------------------------------
# 4. Effort prediction (Random Forest on synthetic history)
# --------------------------------------------------------------------------

def _effort_features(title: str, description: str, labels: str, priority: str,
                     checklist_total: int) -> list[float]:
    text = f"{title} {description}".lower()
    return [
        len(title.split()),
        len(description.split()),
        len([l for l in labels.split(",") if l.strip()]),
        {"low": 0, "medium": 1, "high": 2}.get(priority, 1),
        checklist_total,
        sum(1 for kw in COMPLEXITY_KEYWORDS if kw in text),
        1.0 if "bug" in labels or "fix" in text else 0.0,
    ]


def _synthetic_history(n: int = 320, seed: int = 7) -> tuple[np.ndarray, np.ndarray]:
    """History with a known generating process, so MAE is meaningful.

    In production this is replaced by completed-card actuals
    (created -> Done timestamps); the feature pipeline stays identical.
    """
    rng = np.random.default_rng(seed)
    title_words = rng.integers(2, 12, n)
    desc_words = rng.integers(0, 80, n)
    label_count = rng.integers(0, 4, n)
    priority = rng.integers(0, 3, n)
    checklist = rng.integers(0, 9, n)
    complexity = rng.integers(0, 4, n)
    is_bug = rng.integers(0, 2, n)
    X = np.column_stack([title_words, desc_words, label_count, priority,
                         checklist, complexity, is_bug]).astype(float)
    hours = (1.5 + 0.25 * title_words + 0.05 * desc_words + 1.2 * label_count
             + 0.8 * priority + 0.9 * checklist + 3.5 * complexity
             - 1.0 * is_bug + rng.normal(0, 1.6, n))
    return X, np.clip(hours, 0.5, None)


_EFFORT_MODEL: RandomForestRegressor | None = None
_EFFORT_MAE: float | None = None


def _effort_model() -> tuple[RandomForestRegressor, float]:
    global _EFFORT_MODEL, _EFFORT_MAE
    if _EFFORT_MODEL is None:
        X, y = _synthetic_history()
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=7)
        model = RandomForestRegressor(n_estimators=200, random_state=7, n_jobs=1)
        model.fit(X_train, y_train)
        _EFFORT_MAE = float(mean_absolute_error(y_test, model.predict(X_test)))
        model.fit(X, y)  # refit on all data for serving
        _EFFORT_MODEL = model
    return _EFFORT_MODEL, _EFFORT_MAE or 0.0


def predict_effort(title: str, description: str, labels: str, priority: str,
                   checklist_total: int = 0) -> dict:
    model, mae = _effort_model()
    features = np.array([_effort_features(title, description, labels, priority, checklist_total)])
    tree_preds = np.array([tree.predict(features)[0] for tree in model.estimators_])
    estimate = float(tree_preds.mean())
    spread = float(tree_preds.std())
    importances = dict(zip(
        ["title_words", "description_words", "label_count", "priority",
         "checklist_items", "complexity_keywords", "is_bug"],
        [round(float(v), 3) for v in model.feature_importances_],
    ))
    return {
        "estimated_hours": round(estimate, 1),
        "range_hours": [round(max(0.5, estimate - spread), 1), round(estimate + spread, 1)],
        "suggested_due_in_days": max(1, round(estimate / 6)),
        "holdout_mae_hours": round(mae, 2),
        "feature_importances": importances,
        "model": "random-forest regressor (synthetic history; swap in completed-card actuals)",
    }


# --------------------------------------------------------------------------
# 8. Comment sentiment / urgency
# --------------------------------------------------------------------------

_SENTIMENT_MODEL: Pipeline | None = None


def _sentiment_model() -> Pipeline:
    global _SENTIMENT_MODEL
    if _SENTIMENT_MODEL is None:
        model = Pipeline([("tfidf", _tfidf()), ("clf", _logreg())])
        model.fit([t for t, _ in SENTIMENT_EXAMPLES], [s for _, s in SENTIMENT_EXAMPLES])
        _SENTIMENT_MODEL = model
    return _SENTIMENT_MODEL


URGENCY_WORDS = {"urgent", "asap", "immediately", "now", "today", "deadline",
                 "blocked", "stuck", "waiting", "escalating", "critical"}


def analyze_sentiment(text: str) -> dict:
    model = _sentiment_model()
    proba = model.predict_proba([text])[0]
    distribution = {str(c): round(float(p), 3) for c, p in zip(model.classes_, proba)}
    label = max(distribution, key=distribution.get)
    urgency_hits = sorted(set(_tokens(text)) & URGENCY_WORDS)
    flags = []
    if label in {"frustrated", "blocked", "urgent"} and distribution[label] >= 0.28:
        flags.append(label)
    if urgency_hits and "urgent" not in flags and label != "positive":
        flags.append("urgent-language")
    return {
        "sentiment": label,
        "confidence": distribution[label],
        "distribution": distribution,
        "flags": flags,
        "evidence_terms": urgency_hits,
        "model": "tfidf+logistic-regression",
    }


# --------------------------------------------------------------------------
# 7. Workload / bottleneck analytics + overdue risk
# --------------------------------------------------------------------------

def board_analytics(board, today: date | None = None) -> dict:
    today = today or date.today()
    list_stats, assignee_load, risky = [], Counter(), []
    for lst in board.lists:
        active = [c for c in lst.cards if not c.archived]
        done_list = lst.title.strip().lower() == "done"
        overdue = [c for c in active if c.due_date and c.due_date < today and not done_list]
        high = [c for c in active if c.priority == "high" and not done_list]
        list_stats.append({
            "list_id": lst.id, "title": lst.title, "cards": len(active),
            "overdue": len(overdue), "high_priority": len(high),
            "wip_share": 0.0,
        })
        for card in active:
            if done_list:
                continue
            if card.assignee:
                assignee_load[card.assignee.strip()] += 1
            risk, factors = _card_risk(card, today)
            if risk >= 0.35:
                risky.append({"card_id": card.id, "title": card.title, "list": lst.title,
                              "assignee": card.assignee, "risk": round(risk, 2),
                              "factors": factors})
    total_wip = sum(s["cards"] for s in list_stats if s["title"].strip().lower() != "done") or 1
    for stat in list_stats:
        stat["wip_share"] = round(stat["cards"] / total_wip, 3) if stat["title"].strip().lower() != "done" else 0.0
    bottleneck = max(
        (s for s in list_stats if s["title"].strip().lower() != "done"),
        key=lambda s: (s["overdue"], s["cards"]), default=None,
    )
    insight = "No bottleneck detected — work is spread across lists."
    if bottleneck and (bottleneck["overdue"] > 0 or bottleneck["wip_share"] >= 0.5):
        insight = (f"“{bottleneck['title']}” is the bottleneck: {bottleneck['cards']} cards "
                   f"({int(bottleneck['wip_share'] * 100)}% of WIP), {bottleneck['overdue']} overdue.")
    return {
        "lists": list_stats,
        "assignee_workload": [
            {"assignee": name, "open_cards": count}
            for name, count in assignee_load.most_common()
        ],
        "risky_cards": sorted(risky, key=lambda r: -r["risk"])[:8],
        "bottleneck": bottleneck,
        "insight": insight,
        "model": "explainable risk score (due date, priority, checklist progress, blocked/frustrated comments)",
    }


def _card_risk(card, today: date) -> tuple[float, list[str]]:
    risk, factors = 0.0, []
    if card.due_date:
        days = (today - card.due_date).days
        if days > 0:
            risk += min(0.5, 0.15 + 0.05 * days)
            factors.append(f"overdue by {days}d")
        elif days >= -2:
            risk += 0.2
            factors.append("due within 2 days")
    if card.priority == "high":
        risk += 0.2
        factors.append("high priority")
    total = card.checklist_total
    if total and card.checklist_done / total < 0.5:
        risk += 0.15
        factors.append(f"checklist {card.checklist_done}/{total} done")
    for comment in card.comments:
        flags = analyze_sentiment(comment.body)["flags"]
        if flags:
            risk += 0.15
            factors.append(f"comment flagged {', '.join(flags)}")
            break
    if not (card.assignee or "").strip():
        risk += 0.1
        factors.append("unassigned")
    return min(risk, 1.0), factors


# --------------------------------------------------------------------------
# 3. Board assistant (local extractive; LLM-ready interface)
# --------------------------------------------------------------------------

class LocalAssistant:
    """Extractive summarisation + template generation over board data."""

    name = "local-extractive"

    def summarize(self, board) -> dict:
        analytics = board_analytics(board)
        total = sum(s["cards"] for s in analytics["lists"])
        bullets = [f"{total} active cards across {len(board.lists)} lists."]
        for stat in analytics["lists"]:
            bullets.append(
                f"{stat['title']}: {stat['cards']} cards"
                + (f", {stat['overdue']} overdue" if stat["overdue"] else "")
                + (f", {stat['high_priority']} high priority" if stat["high_priority"] else "")
                + "."
            )
        bullets.append(analytics["insight"])
        if analytics["assignee_workload"]:
            top = analytics["assignee_workload"][0]
            bullets.append(f"Heaviest workload: {top['assignee']} with {top['open_cards']} open cards.")
        return {"summary": " ".join(bullets), "bullets": bullets, "provider": self.name}

    def risks(self, board) -> dict:
        analytics = board_analytics(board)
        if not analytics["risky_cards"]:
            text = "No cards are currently at risk. Nothing overdue, blocked, or unassigned at high priority."
            return {"summary": text, "bullets": [text], "risky_cards": [], "provider": self.name}
        bullets = [
            f"“{r['title']}” ({r['list']}) — risk {int(r['risk'] * 100)}%: {', '.join(r['factors'])}."
            for r in analytics["risky_cards"]
        ]
        return {"summary": f"{len(bullets)} card(s) need attention. " + analytics["insight"],
                "bullets": bullets, "risky_cards": analytics["risky_cards"], "provider": self.name}

    def breakdown(self, card) -> dict:
        text = _card_text(card).lower()
        steps = [f"Clarify acceptance criteria for “{card.title}”",
                 "Reproduce / scope the current behaviour"]
        if any(k in text for k in ("api", "backend", "endpoint", "database")):
            steps += ["Design the API / data-model change", "Implement backend + unit tests"]
        if any(k in text for k in ("ui", "frontend", "page", "form", "button", "design")):
            steps += ["Sketch the UI state (empty, loading, error)", "Implement frontend + wire to API"]
        if any(k in text for k in ("payment", "checkout", "billing", "stripe")):
            steps += ["Handle failure / declined-payment paths", "Verify webhook / confirmation flow"]
        if any(k in text for k in ("model", "ml", "classifier", "embedding", "search")):
            steps += ["Prepare training / evaluation data", "Train baseline and measure offline metrics",
                      "Serve behind an API with confidence scores"]
        steps += ["Test the happy path and edge cases", "Update docs and ship behind a review"]
        return {"summary": f"Suggested breakdown for “{card.title}” ({len(steps)} steps).",
                "subtasks": steps, "provider": self.name}


class LlmAssistant:
    """Optional LLM provider. Only used when explicitly configured via
    TASKBOARD_LLM_PROVIDER=openai and OPENAI_API_KEY; any failure falls
    back to the local provider so the feature never hard-breaks."""

    name = "llm"

    def __init__(self, local: LocalAssistant):
        self.local = local

    def _complete(self, prompt: str) -> str | None:
        if os.environ.get("TASKBOARD_LLM_PROVIDER") != "openai":
            return None
        api_key = os.environ.get("OPENAI_API_KEY")
        if not api_key:
            return None
        try:
            import httpx

            resp = httpx.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={"model": os.environ.get("TASKBOARD_LLM_MODEL", "gpt-4o-mini"),
                      "messages": [{"role": "user", "content": prompt}], "temperature": 0.2},
                timeout=15,
            )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]["content"].strip()
        except Exception:
            return None

    def summarize(self, board) -> dict:
        local = self.local.summarize(board)
        text = self._complete(f"Summarise this task board status in 3 sentences:\n{local['summary']}")
        if text:
            return {**local, "summary": text, "provider": "openai (configured via env)"}
        return local

    def risks(self, board) -> dict:
        return self.local.risks(board)

    def breakdown(self, card) -> dict:
        return self.local.breakdown(card)


def get_assistant():
    return LlmAssistant(LocalAssistant())


# --------------------------------------------------------------------------
# Model info / offline evaluation (for the UI + interviews)
# --------------------------------------------------------------------------

def model_info() -> dict:
    # Holdout accuracy on the seed corpora (small data — indicative only).
    def holdout(examples):
        texts = [t for t, _ in examples]
        labels = [l for _, l in examples]
        if len(set(labels)) < 2 or len(texts) < 10:
            return None
        x_tr, x_te, y_tr, y_te = train_test_split(
            texts, labels, test_size=0.3, random_state=7, stratify=labels)
        model = Pipeline([("tfidf", _tfidf()), ("clf", _logreg())]).fit(x_tr, y_tr)
        return round(float(accuracy_score(y_te, model.predict(x_te))), 3)

    _, mae = _effort_model()
    return {
        "provider": "local scikit-learn (no external API key)",
        "llm_configured": bool(
            os.environ.get("TASKBOARD_LLM_PROVIDER") and os.environ.get("OPENAI_API_KEY")),
        "models": [
            {"feature": "auto-label", "technique": "TF-IDF + one-vs-rest logistic regression",
             "training_examples": len(LABEL_EXAMPLES), "note": "retrained with board cards per request"},
            {"feature": "auto-priority", "technique": "TF-IDF + logistic regression",
             "training_examples": len(PRIORITY_EXAMPLES),
             "holdout_accuracy": holdout(PRIORITY_EXAMPLES)},
            {"feature": "semantic-search / duplicates / assignee",
             "technique": "TF-IDF vectors + cosine similarity",
             "note": "same interface dense embeddings would plug into"},
            {"feature": "effort-prediction", "technique": "random forest regressor",
             "training_examples": 320, "holdout_mae_hours": round(mae, 2)},
            {"feature": "comment-sentiment", "technique": "TF-IDF + logistic regression",
             "training_examples": len(SENTIMENT_EXAMPLES),
             "holdout_accuracy": holdout(SENTIMENT_EXAMPLES)},
            {"feature": "assistant",
             "technique": "extractive summarisation + templates; optional LLM via env var"},
            {"feature": "analytics", "technique": "explainable weighted risk score"},
        ],
    }
