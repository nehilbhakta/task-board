// Browser fetches use the same origin ("" + /api/...), proxied to the
// backend by the rewrite in next.config.ts — no CORS, works on preview
// deployments too. Server-side code (none today) would call the backend
// directly.
export const API_URL =
  typeof window === "undefined"
    ? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
    : "";

export type Card = {
  id: number;
  list_id: number;
  title: string;
  description: string;
  priority: "low" | "medium" | "high";
  due_date: string | null;
  labels: string;
  position: number;
  assignee: string;
  archived: boolean;
  checklist_total: number;
  checklist_done: number;
  comment_count: number;
};

export type ChecklistItem = { id: number; card_id: number; title: string; done: boolean; position: number };
export type CardComment = { id: number; card_id: number; author: string; body: string; created_at: string };
export type CardActivity = { id: number; card_id: number; action: string; created_at: string };
export type CardDetail = Card & {
  checklist_items: ChecklistItem[];
  comments: CardComment[];
  activities: CardActivity[];
};

export type BoardList = { id: number; board_id: number; title: string; position: number; cards: Card[] };
export type Board = { id: number; title: string; description: string; lists: BoardList[] };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`Request failed: ${res.status} ${res.statusText}`);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  listBoards: () => request<Board[]>("/api/boards"),
  getBoard: (id: number) => request<Board>(`/api/boards/${id}`),
  createBoard: (title: string, description: string) =>
    request<Board>("/api/boards", { method: "POST", body: JSON.stringify({ title, description }) }),
  deleteBoard: (id: number) => request<void>(`/api/boards/${id}`, { method: "DELETE" }),
  createList: (boardId: number, title: string) =>
    request<BoardList>(`/api/boards/${boardId}/lists`, { method: "POST", body: JSON.stringify({ title }) }),
  deleteList: (id: number) => request<void>(`/api/lists/${id}`, { method: "DELETE" }),
  createCard: (listId: number, card: Partial<Card> & { title: string }) =>
    request<Card>(`/api/lists/${listId}/cards`, { method: "POST", body: JSON.stringify(card) }),
  updateCard: (id: number, card: Partial<Card>) =>
    request<Card>(`/api/cards/${id}`, { method: "PATCH", body: JSON.stringify(card) }),
  deleteCard: (id: number) => request<void>(`/api/cards/${id}`, { method: "DELETE" }),
  moveCard: (id: number, listId: number, position: number) =>
    request<Card>(`/api/cards/${id}/move`, { method: "POST", body: JSON.stringify({ list_id: listId, position }) }),
  getCardDetail: (id: number) => request<CardDetail>(`/api/cards/${id}/detail`),
  addChecklistItem: (cardId: number, title: string) =>
    request<ChecklistItem>(`/api/cards/${cardId}/checklist`, { method: "POST", body: JSON.stringify({ title }) }),
  updateChecklistItem: (id: number, patch: Partial<ChecklistItem>) =>
    request<ChecklistItem>(`/api/checklist/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteChecklistItem: (id: number) => request<void>(`/api/checklist/${id}`, { method: "DELETE" }),
  addComment: (cardId: number, body: string, author = "Nehil") =>
    request<CardComment>(`/api/cards/${cardId}/comments`, { method: "POST", body: JSON.stringify({ body, author }) }),
  deleteComment: (id: number) => request<void>(`/api/comments/${id}`, { method: "DELETE" }),
};

export function formatDate(value: string | null): string {
  if (!value) return "";
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function labelsOf(card: Card): string[] {
  return card.labels.split(",").map((label) => label.trim()).filter(Boolean);
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "?";
}
