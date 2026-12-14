"use client";

import { useCallback, useEffect, useState } from "react";
import {
  aiApi, pct, type AiAnalytics, type AiAssistantResult, type AiFlaggedComment,
  type AiModelInfo, type AiSearchResult, type Card,
} from "@/lib/api";

/** Board-level AI: assistant, semantic search, analytics, sentiment flags.
 *  All models run locally in the backend (scikit-learn); the panel shows
 *  confidence/evidence and never changes a card by itself. */
export default function AiPanel({ boardId, cards, onOpenCard }: {
  boardId: number;
  cards: Card[];
  onOpenCard: (card: Card) => void;
}) {
  const [assistant, setAssistant] = useState<AiAssistantResult | null>(null);
  const [analytics, setAnalytics] = useState<AiAnalytics | null>(null);
  const [flagged, setFlagged] = useState<AiFlaggedComment[]>([]);
  const [modelInfo, setModelInfo] = useState<AiModelInfo | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AiSearchResult[] | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [a, f, m] = await Promise.all([
        aiApi.analytics(boardId), aiApi.flaggedComments(boardId), aiApi.modelInfo(),
      ]);
      setAnalytics(a); setFlagged(f.flagged); setModelInfo(m);
    } catch {
      setError("AI features need the updated backend — they light up after the backend redeploy.");
    }
  }, [boardId]);

  useEffect(() => { load(); }, [load]);

  async function runAssistant(action: "summarize" | "risks") {
    setBusy(action); setError("");
    try { setAssistant(await aiApi.assistant(boardId, action)); }
    catch { setError("Assistant unavailable — updated backend not deployed yet."); }
    finally { setBusy(""); }
  }

  async function runSearch(event: React.FormEvent) {
    event.preventDefault();
    if (!query.trim()) return;
    setBusy("search"); setError("");
    try { setResults((await aiApi.search(boardId, query.trim())).results); }
    catch { setError("Semantic search unavailable — updated backend not deployed yet."); }
    finally { setBusy(""); }
  }

  function openById(cardId: number) {
    const card = cards.find((c) => c.id === cardId);
    if (card) onOpenCard(card);
  }

  const maxWip = Math.max(1, ...(analytics?.lists.map((l) => l.cards) ?? [1]));

  return (
    <section className="ai-panel" aria-label="AI insights">
      <div className="ai-panel-head">
        <h2>AI insights</h2>
        <span className="ai-badge">local ML · no API key</span>
        <div className="row" style={{ marginLeft: "auto" }}>
          <button type="button" className="secondary" disabled={busy === "summarize"}
            onClick={() => runAssistant("summarize")}>
            {busy === "summarize" ? "Summarising…" : "Summarise board"}
          </button>
          <button type="button" className="secondary" disabled={busy === "risks"}
            onClick={() => runAssistant("risks")}>
            {busy === "risks" ? "Checking…" : "What is at risk?"}
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}

      {assistant && (
        <div className="ai-block">
          <p style={{ margin: 0 }}>{assistant.summary}</p>
          {assistant.bullets && assistant.bullets.length > 1 && (
            <ul className="ai-list">
              {assistant.bullets.map((b, i) => <li key={i}>{b}</li>)}
            </ul>
          )}
          <p className="ai-note">Provider: {assistant.provider}
            {assistant.provider === "local-extractive"
              ? " (extractive summary over live board data; an LLM can be plugged in via env var)"
              : ""}</p>
        </div>
      )}

      <form onSubmit={runSearch} className="ai-search">
        <input value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Semantic search — try “sign in problem” or “payment failure”"
          aria-label="Semantic search" />
        <button type="submit" disabled={busy === "search"}>
          {busy === "search" ? "Searching…" : "Search by meaning"}
        </button>
      </form>
      {results !== null && (
        <div className="ai-block">
          {results.length === 0 && <p className="muted" style={{ margin: 0 }}>No semantically similar cards.</p>}
          {results.map((r) => (
            <button key={r.card_id} type="button" className="ai-result" onClick={() => openById(r.card_id)}>
              <span>{r.title}</span>
              <span className="ai-score">{pct(r.score)} match</span>
              {r.matched_terms.length > 0 && (
                <span className="muted">matched: {r.matched_terms.join(", ")}</span>
              )}
            </button>
          ))}
          <p className="ai-note">TF-IDF vectors + cosine similarity.</p>
        </div>
      )}

      {analytics && (
        <div className="ai-grid">
          <div className="ai-block">
            <h3>Workload &amp; bottleneck</h3>
            <p style={{ margin: 0 }}>{analytics.insight}</p>
            {analytics.lists.map((l) => (
              <div key={l.list_id} className="ai-bar-row">
                <span>{l.title}</span>
                <span className="ai-bar"><span style={{ width: `${(l.cards / maxWip) * 100}%` }} /></span>
                <span className="muted">{l.cards} cards{l.overdue ? ` · ${l.overdue} overdue` : ""}</span>
              </div>
            ))}
            {analytics.assignee_workload.map((w) => (
              <p key={w.assignee} className="ai-row">
                <span>{w.assignee}</span><span className="muted">{w.open_cards} open</span>
              </p>
            ))}
          </div>

          <div className="ai-block">
            <h3>Overdue / at-risk cards</h3>
            {analytics.risky_cards.length === 0 && <p className="muted" style={{ margin: 0 }}>Nothing at risk right now.</p>}
            {analytics.risky_cards.map((r) => (
              <button key={r.card_id} type="button" className="ai-result" onClick={() => openById(r.card_id)}>
                <span>{r.title}</span>
                <span className="ai-score risk">{pct(r.risk)} risk</span>
                <span className="muted">{r.factors.join(" · ")}</span>
              </button>
            ))}
            <p className="ai-note">{analytics.model}</p>
          </div>

          <div className="ai-block">
            <h3>Flagged comments</h3>
            {flagged.length === 0 && <p className="muted" style={{ margin: 0 }}>No frustrated, blocked, or urgent comments.</p>}
            {flagged.map((f) => (
              <button key={f.comment_id} type="button" className="ai-result" onClick={() => openById(f.card_id)}>
                <span>“{f.body}”</span>
                <span className="ai-flags">
                  {f.flags.map((flag) => <span key={flag} className="pill high">{flag}</span>)}
                </span>
                <span className="muted">{f.author} on {f.card_title} · {f.sentiment} {pct(f.confidence)}</span>
              </button>
            ))}
            <p className="ai-note">TF-IDF + logistic regression sentiment classifier.</p>
          </div>
        </div>
      )}

      {modelInfo && (
        <details className="ai-models">
          <summary>Models behind this panel ({modelInfo.provider})</summary>
          <ul className="ai-list">
            {modelInfo.models.map((m) => (
              <li key={m.feature}>
                <strong>{m.feature}</strong> — {m.technique}
                {m.training_examples ? ` · ${m.training_examples} training examples` : ""}
                {m.holdout_accuracy !== undefined ? ` · holdout accuracy ${pct(m.holdout_accuracy)}` : ""}
                {m.holdout_mae_hours !== undefined ? ` · holdout MAE ${m.holdout_mae_hours}h` : ""}
                {m.note ? ` · ${m.note}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
