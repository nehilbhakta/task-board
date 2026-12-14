"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import CardDialog from "@/components/CardDialog";
import AiPanel from "@/components/AiPanel";
import {
  aiApi, api, formatDate, initials, labelsOf, pct,
  type AiAssignee, type AiDuplicate, type AiSuggestion, type Board, type Card,
} from "@/lib/api";

type QuickAi = { suggestion: AiSuggestion; duplicates: AiDuplicate[]; assignee: AiAssignee };
type PendingMeta = { labels: string[]; priority: Card["priority"] | ""; assignee: string };

function dueStatus(dueDate: string | null, done: boolean): "overdue" | "today" | "" {
  if (!dueDate || done) return "";
  const [year, month, day] = dueDate.split("-").map(Number);
  const due = new Date(year, month - 1, day);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (due.getTime() < today.getTime()) return "overdue";
  if (due.getTime() === today.getTime()) return "today";
  return "";
}

export default function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const boardId = Number(id);
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [view, setView] = useState<"board" | "calendar">("board");
  const [showArchived, setShowArchived] = useState(false);
  const [newListTitle, setNewListTitle] = useState("");
  const [newCardTitle, setNewCardTitle] = useState<Record<number, string>>({});
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [dragOverList, setDragOverList] = useState<number | null>(null);
  const [draggingCard, setDraggingCard] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{ cardId: number; before: boolean } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Card | null>(null);
  const [monthOffset, setMonthOffset] = useState(0);
  const [showAi, setShowAi] = useState(false);
  const [quickAi, setQuickAi] = useState<Record<number, QuickAi>>({});
  const [pendingMeta, setPendingMeta] = useState<Record<number, PendingMeta>>({});
  const aiTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const searchRef = useRef<HTMLInputElement>(null);
  const quickAddRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const deleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(
    () => api.getBoard(boardId).then(setBoard).catch(() => setError("Could not load this board. Is the backend running?")),
    [boardId],
  );
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable;
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "/") { event.preventDefault(); searchRef.current?.focus(); }
      if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        const first = board?.lists[0];
        if (first) quickAddRefs.current[first.id]?.focus();
      }
      if (event.key.toLowerCase() === "c") setView((v) => (v === "board" ? "calendar" : "board"));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [board]);

  const archivedCards = useMemo(
    () => (board ? board.lists.flatMap((list) => list.cards.filter((c) => c.archived).map((c) => ({ card: c, listTitle: list.title }))) : []),
    [board],
  );

  function matches(card: Card): boolean {
    if (card.archived || card.id === pendingDelete?.id) return false;
    const needle = search.trim().toLowerCase();
    const textOk = !needle || card.title.toLowerCase().includes(needle) || card.description.toLowerCase().includes(needle)
      || labelsOf(card).some((label) => label.toLowerCase().includes(needle))
      || (card.assignee ?? "").toLowerCase().includes(needle);
    return textOk && (priorityFilter === "all" || card.priority === priorityFilter);
  }

  async function createList(event: React.FormEvent) {
    event.preventDefault();
    if (!newListTitle.trim()) return;
    await api.createList(boardId, newListTitle.trim());
    setNewListTitle(""); await load();
  }

  async function createCard(listId: number) {
    const title = (newCardTitle[listId] ?? "").trim();
    if (!title) return;
    const meta = pendingMeta[listId];
    await api.createCard(listId, {
      title,
      ...(meta?.labels.length ? { labels: meta.labels.join(",") } : {}),
      ...(meta?.priority ? { priority: meta.priority } : {}),
      ...(meta?.assignee ? { assignee: meta.assignee } : {}),
    });
    setNewCardTitle((prev) => ({ ...prev, [listId]: "" }));
    setQuickAi((prev) => { const next = { ...prev }; delete next[listId]; return next; });
    setPendingMeta((prev) => { const next = { ...prev }; delete next[listId]; return next; });
    await load();
  }

  // Debounced AI check while typing a new card title: label/priority
  // suggestion, duplicate warning, assignee recommendation. Suggestions
  // only apply when the user clicks a chip — never silently.
  function onQuickTitle(listId: number, title: string) {
    setNewCardTitle((prev) => ({ ...prev, [listId]: title }));
    if (aiTimers.current[listId]) clearTimeout(aiTimers.current[listId]);
    if (title.trim().length < 8) return;
    aiTimers.current[listId] = setTimeout(async () => {
      try {
        const [suggestion, dup, assignee] = await Promise.all([
          aiApi.suggest(title.trim(), "", boardId),
          aiApi.duplicates(boardId, title.trim()),
          aiApi.recommendAssignee(boardId, title.trim(), "", ""),
        ]);
        setQuickAi((prev) => ({ ...prev, [listId]: { suggestion, duplicates: dup.duplicates, assignee } }));
      } catch { /* AI backend not deployed yet — quick-add still works */ }
    }, 600);
  }

  function toggleMetaLabel(listId: number, label: string) {
    setPendingMeta((prev) => {
      const meta = prev[listId] ?? { labels: [], priority: "" as const, assignee: "" };
      const labels = meta.labels.includes(label)
        ? meta.labels.filter((l) => l !== label) : [...meta.labels, label];
      return { ...prev, [listId]: { ...meta, labels } };
    });
  }

  async function handleDrop(event: React.DragEvent, listId: number, position: number) {
    event.preventDefault();
    setDragOverList(null); setDraggingCard(null); setDropTarget(null);
    const cardId = Number(event.dataTransfer.getData("text/plain"));
    if (!cardId) return;
    try { await api.moveCard(cardId, listId, position); await load(); }
    catch { setError("Could not move the card. Try again."); }
  }

  function requestDelete(card: Card) {
    setSelectedCard(null);
    setPendingDelete(card);
    if (deleteTimer.current) clearTimeout(deleteTimer.current);
    deleteTimer.current = setTimeout(async () => {
      setPendingDelete(null);
      try { await api.deleteCard(card.id); } catch { setError("Could not delete the card."); }
      await load();
    }, 6000);
  }

  function undoDelete() {
    if (deleteTimer.current) clearTimeout(deleteTimer.current);
    setPendingDelete(null);
  }

  if (!board) return <p>{error || "Loading board…"}</p>;

  const allVisible = board.lists.flatMap((list) =>
    list.cards.filter(matches).map((card) => ({ card, done: list.title.trim().toLowerCase() === "done" })));

  // Calendar month cells
  const base = new Date(); base.setDate(1); base.setMonth(base.getMonth() + monthOffset);
  const year = base.getFullYear(), month = base.getMonth();
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: { date: Date; outside: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(year, month, i - firstDow + 1);
    cells.push({ date: d, outside: d.getMonth() !== month });
    if (i >= firstDow + daysInMonth && d.getDay() === 6) break;
  }
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todayIso = iso(new Date());

  return (
    <>
      <div className="board-head">
        <p className="eyebrow"><Link href="/">← All boards</Link></p>
        <h1>{board.title}</h1>
        {board.description && <p className="muted" style={{ margin: 0 }}>{board.description}</p>}
      </div>
      {error && <p className="error">{error}</p>}

      <div className="toolbar">
        <div className="view-toggle" role="tablist" aria-label="View">
          <button type="button" className={view === "board" ? "active" : ""} onClick={() => setView("board")}>Board</button>
          <button type="button" className={view === "calendar" ? "active" : ""} onClick={() => setView("calendar")}>Calendar</button>
        </div>
        <input ref={searchRef} type="search" placeholder="Search cards, labels, people…" value={search}
          onChange={(e) => setSearch(e.target.value)} aria-label="Search cards" />
        <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} aria-label="Filter by priority">
          <option value="all">All priorities</option><option value="high">High</option>
          <option value="medium">Medium</option><option value="low">Low</option>
        </select>
        <button type="button" className="secondary" onClick={() => setShowArchived((v) => !v)}>
          Archived ({archivedCards.length})
        </button>
        <button type="button" className={showAi ? "" : "secondary"} onClick={() => setShowAi((v) => !v)}>
          AI insights
        </button>
        <span className="shortcut-hint"><kbd>/</kbd> search · <kbd>n</kbd> new card · <kbd>c</kbd> calendar</span>
        <form onSubmit={createList} className="row" style={{ marginLeft: "auto" }}>
          <input value={newListTitle} onChange={(e) => setNewListTitle(e.target.value)} placeholder="New list title" aria-label="New list title" />
          <button type="submit">Add list</button>
        </form>
      </div>

      {showAi && (
        <AiPanel boardId={boardId}
          cards={board.lists.flatMap((list) => list.cards)}
          onOpenCard={setSelectedCard} />
      )}

      {view === "calendar" ? (
        <section className="calendar" aria-label="Calendar">
          <div className="calendar-head">
            <h2>{base.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2>
            <button type="button" className="secondary" onClick={() => setMonthOffset((v) => v - 1)}>← Prev</button>
            <button type="button" className="secondary" onClick={() => setMonthOffset(0)}>Today</button>
            <button type="button" className="secondary" onClick={() => setMonthOffset((v) => v + 1)}>Next →</button>
          </div>
          <div className="calendar-grid">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="calendar-dow">{d}</div>)}
            {cells.map(({ date, outside }) => {
              const key = iso(date);
              const dayCards = allVisible.filter(({ card }) => card.due_date === key);
              return (
                <div key={key} className={`calendar-cell${outside ? " outside" : ""}${key === todayIso ? " today-cell" : ""}`}>
                  <span className="calendar-day">{date.getDate()}</span>
                  {dayCards.map(({ card, done }) => (
                    <button key={card.id} type="button"
                      className={`calendar-card${dueStatus(card.due_date, done) === "overdue" ? " overdue" : ""}`}
                      onClick={() => setSelectedCard(card)}>{card.title}</button>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="columns">
          {board.lists.map((list) => {
            const visible = list.cards.filter(matches);
            const isDoneList = list.title.trim().toLowerCase() === "done";
            return (
              <section key={list.id} className={`column ${dragOverList === list.id ? "drag-over" : ""}`}
                onDragOver={(e) => { e.preventDefault(); setDragOverList(list.id); }}
                onDragLeave={() => setDragOverList(null)}
                onDrop={(e) => handleDrop(e, list.id, visible.length)}>
                <div className="column-head">
                  <h2>{list.title} <span className="count">{visible.length}</span></h2>
                  <button type="button" className="secondary danger" onClick={async () => {
                    if (window.confirm(`Delete the “${list.title}” list and its cards?`)) { await api.deleteList(list.id); await load(); }
                  }}>Delete</button>
                </div>
                {visible.length === 0 && <p className="drop-hint">Drop cards here</p>}
                {visible.map((card, index) => (
                  <article key={card.id}
                    className={`task-card${draggingCard === card.id ? " dragging" : ""}${dropTarget?.cardId === card.id ? (dropTarget.before ? " drop-before" : " drop-after") : ""}`}
                    draggable tabIndex={0} role="button" aria-label={`Open ${card.title}`}
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(card.id)); e.dataTransfer.effectAllowed = "move"; setDraggingCard(card.id); }}
                    onDragEnd={() => { setDraggingCard(null); setDropTarget(null); }}
                    onDragOver={(e) => {
                      e.preventDefault(); e.stopPropagation();
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      setDropTarget({ cardId: card.id, before: e.clientY < rect.top + rect.height / 2 });
                      setDragOverList(list.id);
                    }}
                    onDrop={(e) => {
                      e.stopPropagation();
                      const before = dropTarget?.cardId === card.id ? dropTarget.before : true;
                      handleDrop(e, list.id, before ? index : index + 1);
                    }}
                    onClick={() => setSelectedCard(card)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedCard(card); } }}>
                    <h3>{card.title}</h3>
                    {card.description && <p>{card.description}</p>}
                    <div className="meta">
                      <span className={`pill ${card.priority}`}>{card.priority}</span>
                      {labelsOf(card).map((label) => <span key={label} className="pill">{label}</span>)}
                      {card.due_date && (
                        <span className={`due ${dueStatus(card.due_date, isDoneList)}`}>
                          {dueStatus(card.due_date, isDoneList) === "overdue" ? "Overdue · " : dueStatus(card.due_date, isDoneList) === "today" ? "Due today · " : "Due "}
                          {formatDate(card.due_date)}
                        </span>
                      )}
                    </div>
                    {(card.checklist_total > 0 || card.comment_count > 0 || card.assignee) && (
                      <div className="card-foot">
                        {card.checklist_total > 0 && (
                          <>
                            <span>{card.checklist_done}/{card.checklist_total}</span>
                            <span className="check-progress"><span style={{ width: `${Math.round((card.checklist_done / card.checklist_total) * 100)}%` }} /></span>
                          </>
                        )}
                        {card.comment_count > 0 && <span>{card.comment_count} comment{card.comment_count === 1 ? "" : "s"}</span>}
                        {card.assignee && <span className="avatar" title={card.assignee} aria-label={`Assigned to ${card.assignee}`}>{initials(card.assignee)}</span>}
                      </div>
                    )}
                  </article>
                ))}
                <div className="quick-add">
                  <input ref={(el) => { quickAddRefs.current[list.id] = el; }}
                    value={newCardTitle[list.id] ?? ""}
                    onChange={(e) => onQuickTitle(list.id, e.target.value)}
                    placeholder="New card title" aria-label={`New card title for ${list.title}`}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); createCard(list.id); } }} />
                  <button type="button" onClick={() => createCard(list.id)}>Add</button>
                </div>
                {quickAi[list.id] && (newCardTitle[list.id] ?? "").trim().length >= 8 && (
                  <div className="quick-ai" aria-label="AI suggestions">
                    <span className="ai-badge">AI</span>
                    {quickAi[list.id].suggestion.labels.map(({ label, confidence }) => (
                      <button key={label} type="button"
                        className={`ai-chip${pendingMeta[list.id]?.labels.includes(label) ? " selected" : ""}`}
                        title={`Suggested label, ${pct(confidence)} confidence`}
                        onClick={() => toggleMetaLabel(list.id, label)}>
                        {label} {pct(confidence)}
                      </button>
                    ))}
                    <button type="button"
                      className={`ai-chip${pendingMeta[list.id]?.priority ? " selected" : ""}`}
                      title="Suggested priority"
                      onClick={() => setPendingMeta((prev) => ({
                        ...prev,
                        [list.id]: {
                          ...(prev[list.id] ?? { labels: [], priority: "" as const, assignee: "" }),
                          priority: quickAi[list.id].suggestion.priority.value as Card["priority"],
                        },
                      }))}>
                      {quickAi[list.id].suggestion.priority.value} priority{" "}
                      {pct(quickAi[list.id].suggestion.priority.confidence)}
                    </button>
                    {quickAi[list.id].assignee.recommendations[0] && (
                      <button type="button"
                        className={`ai-chip${pendingMeta[list.id]?.assignee ? " selected" : ""}`}
                        title="Recommended assignee from similar past cards"
                        onClick={() => setPendingMeta((prev) => ({
                          ...prev,
                          [list.id]: {
                            ...(prev[list.id] ?? { labels: [], priority: "" as const, assignee: "" }),
                            assignee: quickAi[list.id].assignee.recommendations[0].assignee,
                          },
                        }))}>
                        @{quickAi[list.id].assignee.recommendations[0].assignee}{" "}
                        {pct(quickAi[list.id].assignee.recommendations[0].confidence)}
                      </button>
                    )}
                    {quickAi[list.id].duplicates.map((dup) => (
                      <p key={dup.card_id} className="ai-dupe">
                        Possible duplicate ({pct(dup.similarity)} similar): “{dup.title}”
                      </p>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {board.lists.length === 0 && <p className="empty">This board has no lists yet. Add one above.</p>}

      {showArchived && (
        <section className="archived-panel" aria-label="Archived cards">
          <p className="eyebrow" style={{ margin: 0 }}>Archived cards</p>
          {archivedCards.length === 0 && <p className="muted" style={{ margin: 0 }}>Nothing archived.</p>}
          {archivedCards.map(({ card, listTitle }) => (
            <div key={card.id} className="archived-row">
              <span>{card.title} <span className="muted">· {listTitle}</span></span>
              <button type="button" className="secondary" onClick={async () => { await api.updateCard(card.id, { archived: false }); await load(); }}>Restore</button>
              <button type="button" className="danger" onClick={() => requestDelete(card)}>Delete</button>
            </div>
          ))}
        </section>
      )}

      {pendingDelete && (
        <div className="toast" role="status">
          <span>Deleted “{pendingDelete.title}”</span>
          <button type="button" onClick={undoDelete}>Undo</button>
        </div>
      )}

      {selectedCard && (
        <CardDialog card={selectedCard} boardId={boardId}
          onClose={() => setSelectedCard(null)}
          onSaved={async () => { setSelectedCard(null); await load(); }}
          onDeleteRequest={requestDelete} />
      )}
    </>
  );
}
