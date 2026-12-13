"use client";

import { useCallback, useEffect, useState } from "react";
import { api, initials, type Card, type CardDetail } from "@/lib/api";

type Props = {
  card: Card;
  onClose: () => void;
  onSaved: () => void;
  onDeleteRequest: (card: Card) => void;
};

export default function CardDialog({ card, onClose, onSaved, onDeleteRequest }: Props) {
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

  const loadDetail = useCallback(() => {
    api.getCardDetail(card.id).then(setDetail).catch(() => setError("Could not load card detail."));
  }, [card.id]);

  useEffect(() => { loadDetail(); }, [loadDetail]);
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
