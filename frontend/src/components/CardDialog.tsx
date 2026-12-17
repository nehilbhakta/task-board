"use client";

import { useCallback, useEffect, useState } from "react";
import {
  aiApi, api, initials, pct, type AiAssignee, type AiEffort, type AiSentiment,
  type AiSuggestion, type Card, type CardDetail,
} from "@/lib/api";

type Props = {
  card: Card;
  boardId: number;
  onClose: () => void;
  onSaved: () => void;
  onDeleteRequest: (card: Card) => void;
};

export default function CardDialog({ card, boardId, onClose, onSaved, onDeleteRequest }: Props) {
  const [detail, setDetail] = useState<CardDetail | null>(null);
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  const [priority, setPriority] = useState<Card["priority"]>(card.priority);
  const [dueDate, setDueDate] = useState(card.due_date ?? "");
  const [labels, setLabels] = useState(card.labels);
  const [assignee, setAssignee] = useState(card.assignee ?? "");
  const [newCheck, setNewCheck] = useState("");
  const [newComment, setNewComment] = useState("");
  const [error, setError] = useState("");
  const [aiBusy, setAiBusy] = useState("");
  const [suggestion, setSuggestion] = useState<AiSuggestion | null>(null);
  const [effort, setEffort] = useState<AiEffort | null>(null);
  const [assigneeRec, setAssigneeRec] = useState<AiAssignee | null>(null);
  const [subtasks, setSubtasks] = useState<string[] | null>(null);
  const [commentFlags, setCommentFlags] = useState<Record<number, AiSentiment>>({});

  const loadDetail = useCallback(() => {
    api.getCardDetail(card.id).then(setDetail).catch(() => setError("Could not load card detail."));
  }, [card.id]);

  useEffect(() => { loadDetail(); }, [loadDetail]);
  useEffect(() => {
    aiApi.commentSentiment(card.id)
      .then((res) => setCommentFlags(Object.fromEntries(res.comments.map((c) => [c.comment_id, c]))))
      .catch(() => { /* AI backend not deployed yet */ });
  }, [card.id, detail?.comments.length]);

  async function runAi(kind: string, fn: () => Promise<void>) {
    setAiBusy(kind); setError("");
    try { await fn(); }
    catch { setError("AI unavailable — updated backend not deployed yet."); }
    finally { setAiBusy(""); }
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    try {
      await api.updateCard(card.id, { title: title.trim(), description, priority, due_date: dueDate || null, labels, assignee: assignee.trim() });
      onSaved();
    } catch { setError("Could not save the card. Check the backend and try again."); }
  }

  async function toggleArchived() {
    await api.updateCard(card.id, { archived: !card.archived });
    onSaved();
  }

  const doneCount = detail?.checklist_items.filter((i) => i.done).length ?? 0;
  const totalCount = detail?.checklist_items.length ?? 0;

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Card detail" onClick={(e) => e.stopPropagation()}>
        <div>
          <p className="eyebrow">Card detail{card.archived ? " · Archived" : ""}</p>
          <h2>{title || card.title}</h2>
        </div>
        {error && <p className="error">{error}</p>}
        <form onSubmit={save}>
          <div className="detail-grid">
            <div style={{ display: "grid", gap: 22, alignContent: "start" }}>
              <section className="detail-section">
                <h3>Title &amp; description</h3>
                <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Description" rows={4} placeholder="What needs doing, and how will we know it is done?" />
              </section>


              <section className="detail-section ai-card-section">
                <h3>AI assist <span className="ai-badge">local ML</span></h3>
                <div className="row">
                  <button type="button" className="secondary" disabled={aiBusy === "suggest"}
                    onClick={() => runAi("suggest", async () =>
                      setSuggestion(await aiApi.suggest(title, description, boardId)))}>
                    Suggest labels &amp; priority
                  </button>
                  <button type="button" className="secondary" disabled={aiBusy === "effort"}
                    onClick={() => runAi("effort", async () =>
                      setEffort(await aiApi.predictEffort(title, description, labels, priority, totalCount)))}>
                    Estimate effort
                  </button>
                  <button type="button" className="secondary" disabled={aiBusy === "assignee"}
                    onClick={() => runAi("assignee", async () =>
                      setAssigneeRec(await aiApi.recommendAssignee(boardId, title, description, labels)))}>
                    Recommend assignee
                  </button>
                  <button type="button" className="secondary" disabled={aiBusy === "breakdown"}
                    onClick={() => runAi("breakdown", async () =>
                      setSubtasks((await aiApi.assistant(boardId, "breakdown", card.id)).subtasks ?? []))}>
                    Break into subtasks
                  </button>
                </div>
                {suggestion && (
                  <div className="ai-block">
                    <div className="row">
                      {suggestion.labels.map(({ label, confidence }) => (
                        <button key={label} type="button" className="ai-chip"
                          title="Click to add this label"
                          onClick={() => setLabels((prev) =>
                            [...new Set([...prev.split(",").map((l) => l.trim()).filter(Boolean), label])].join(","))}>
                          + {label} {pct(confidence)}
                        </button>
                      ))}
                      <button type="button" className="ai-chip"
                        onClick={() => setPriority(suggestion.priority.value as Card["priority"])}>
                        Set {suggestion.priority.value} priority {pct(suggestion.priority.confidence)}
                      </button>
                    </div>
                    <p className="ai-note">
                      {suggestion.model} · trained on {suggestion.training_examples} examples
                      {suggestion.evidence_terms.length ? ` · evidence: ${suggestion.evidence_terms.join(", ")}` : ""}
                      . Click a chip to apply — nothing changes until you save.
                    </p>
                  </div>
                )}
                {effort && (
                  <div className="ai-block">
                    <p style={{ margin: 0 }}>
                      Estimated <strong>{effort.estimated_hours}h</strong>{" "}
                      (range {effort.range_hours[0]}–{effort.range_hours[1]}h, holdout MAE{" "}
                      {effort.holdout_mae_hours}h) · suggested due in {effort.suggested_due_in_days} day(s)
                    </p>
                    <button type="button" className="ai-chip"
                      onClick={() => {
                        const d = new Date(); d.setDate(d.getDate() + effort.suggested_due_in_days);
                        setDueDate(d.toISOString().slice(0, 10));
                      }}>
                      Apply suggested due date
                    </button>
                    <p className="ai-note">{effort.model}</p>
                  </div>
                )}
                {assigneeRec && (
                  <div className="ai-block">
                    <div className="row">
                      {assigneeRec.recommendations.map((r) => (
                        <button key={r.assignee} type="button" className="ai-chip"
                          onClick={() => setAssignee(r.assignee)}>
                          @{r.assignee} {pct(r.confidence)}
                        </button>
                      ))}
                    </div>
                    {assigneeRec.evidence.length > 0 && (
                      <p className="ai-note">
                        Similar past cards: {assigneeRec.evidence.map((e) =>
                          `“${e.title}” (${e.assignee}, ${pct(e.similarity)})`).join("; ")}
                      </p>
                    )}
                  </div>
                )}
                {subtasks && (
                  <div className="ai-block">
                    <ul className="ai-list">{subtasks.map((t, i) => <li key={i}>{t}</li>)}</ul>
                    <button type="button" className="secondary"
                      onClick={async () => {
                        for (const t of subtasks) await api.addChecklistItem(card.id, t);
                        setSubtasks(null); loadDetail();
                      }}>
                      Add all as checklist items
                    </button>
                  </div>
                )}
              </section>

              <section className="detail-section">
                <h3>Checklist{totalCount ? ` · ${doneCount}/${totalCount}` : ""}</h3>
                {totalCount > 0 && (
                  <div className="check-progress" aria-label={`${doneCount} of ${totalCount} done`}>
                    <span style={{ width: `${Math.round((doneCount / totalCount) * 100)}%` }} />
                  </div>
                )}
                <div className="checklist">
                  {(detail?.checklist_items ?? []).map((item) => (
                    <div key={item.id} className={`check-item${item.done ? " done" : ""}`}>
                      <input type="checkbox" checked={item.done} aria-label={item.title}
                        onChange={async (e) => { await api.updateChecklistItem(item.id, { done: e.target.checked }); loadDetail(); }} />
                      <span>{item.title}</span>
                      <button type="button" className="danger" aria-label={`Remove ${item.title}`}
                        onClick={async () => { await api.deleteChecklistItem(item.id); loadDetail(); }}>Remove</button>
                    </div>
                  ))}
                </div>
                <div className="quick-add">
                  <input value={newCheck} onChange={(e) => setNewCheck(e.target.value)} placeholder="Add a subtask" aria-label="New checklist item"
                    onKeyDown={async (e) => {
                      if (e.key === "Enter") { e.preventDefault(); if (!newCheck.trim()) return; await api.addChecklistItem(card.id, newCheck.trim()); setNewCheck(""); loadDetail(); }
                    }} />
                  <button type="button" className="secondary" onClick={async () => { if (!newCheck.trim()) return; await api.addChecklistItem(card.id, newCheck.trim()); setNewCheck(""); loadDetail(); }}>Add</button>
                </div>
              </section>

              <section className="detail-section">
                <h3>Comments</h3>
                {(detail?.comments ?? []).map((comment) => (
                  <div key={comment.id} className="comment">
                    <div className="comment-head">
                      <span className="avatar" aria-hidden="true">{initials(comment.author)}</span>
                      <strong>{comment.author}</strong>
                      <span className="muted">{new Date(comment.created_at).toLocaleString()}</span>
                      {(commentFlags[comment.id]?.flags ?? []).map((flag) => (
                        <span key={flag} className="pill high"
                          title={`Sentiment: ${commentFlags[comment.id].sentiment} ${pct(commentFlags[comment.id].confidence)}`}>
                          {flag}
                        </span>
                      ))}
                      <button type="button" className="danger" onClick={async () => { await api.deleteComment(comment.id); loadDetail(); }}>Delete</button>
                    </div>
                    <p>{comment.body}</p>
                  </div>
                ))}
                {detail && detail.comments.length === 0 && <p className="muted" style={{ margin: 0 }}>No comments yet.</p>}
                <div className="quick-add">
                  <input value={newComment} onChange={(e) => setNewComment(e.target.value)} placeholder="Write a comment" aria-label="New comment"
                    onKeyDown={async (e) => {
                      if (e.key === "Enter") { e.preventDefault(); if (!newComment.trim()) return; await api.addComment(card.id, newComment.trim()); setNewComment(""); loadDetail(); }
                    }} />
                  <button type="button" className="secondary" onClick={async () => { if (!newComment.trim()) return; await api.addComment(card.id, newComment.trim()); setNewComment(""); loadDetail(); }}>Post</button>
                </div>
              </section>

              <section className="detail-section">
                <h3>Activity</h3>
                <div className="activity">
                  {(detail?.activities ?? []).map((activity) => (
                    <div key={activity.id} className="activity-row">
                      <span>{activity.action}</span>
                      <time>{new Date(activity.created_at).toLocaleString()}</time>
                    </div>
                  ))}
                  {detail && detail.activities.length === 0 && <p className="muted" style={{ margin: 0 }}>No activity recorded yet.</p>}
                </div>
              </section>
            </div>

            <aside className="side-fields">
              <label>Assignee
                <span className="row">
                  {assignee.trim() && <span className="avatar" aria-hidden="true">{initials(assignee)}</span>}
                  <input value={assignee} onChange={(e) => setAssignee(e.target.value)} placeholder="e.g. Priya Shah" style={{ flex: 1, minWidth: 0 }} />
                </span>
              </label>
              <label>Priority
                <select value={priority} onChange={(e) => setPriority(e.target.value as Card["priority"])}>
                  <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                </select>
              </label>
              <label>Due date
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </label>
              <label>Labels (comma-separated)
                <input value={labels} onChange={(e) => setLabels(e.target.value)} placeholder="frontend, backend" />
              </label>
              <button type="button" className="secondary" onClick={toggleArchived}>
                {card.archived ? "Restore from archive" : "Archive card"}
              </button>
              <button type="button" className="danger" onClick={() => onDeleteRequest(card)}>Delete card</button>
            </aside>
          </div>
          <div className="row" style={{ marginTop: 20 }}>
            <button type="submit">Save changes</button>
            <button type="button" className="secondary" onClick={onClose}>Close</button>
          </div>
        </form>
      </div>
    </div>
  );
}
