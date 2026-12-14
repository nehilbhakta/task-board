"""AI endpoints. Every response carries confidence/evidence and the
model that produced it; nothing here mutates a card — suggestions are
applied only when the user accepts them in the UI."""

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import models
from ..ai import service
from ..database import get_db
from .boards import _get_board_or_404
from .cards import _get_card_or_404

router = APIRouter(prefix="/api", tags=["ai"])


class SuggestIn(BaseModel):
    title: str = Field(min_length=1, max_length=500)
    description: str = ""
    board_id: int | None = None


class DuplicateIn(BaseModel):
    board_id: int
    title: str = Field(min_length=1, max_length=500)
    description: str = ""
    exclude_card_id: int | None = None


class EffortIn(BaseModel):
    title: str = Field(min_length=1, max_length=500)
    description: str = ""
    labels: str = ""
    priority: str = "medium"
    checklist_total: int = 0


class AssigneeIn(BaseModel):
    board_id: int
    title: str = Field(min_length=1, max_length=500)
    description: str = ""
    labels: str = ""


class SentimentIn(BaseModel):
    text: str = Field(min_length=1, max_length=5000)


class AssistantIn(BaseModel):
    action: str = Field(pattern="^(summarize|risks|breakdown)$")
    card_id: int | None = None


def _board_cards(db: Session, board_id: int) -> list[models.Card]:
    board = _get_board_or_404(db, board_id)
    return [card for lst in board.lists for card in lst.cards]


@router.get("/ai/model-info")
def model_info():
    return service.model_info()


@router.post("/ai/suggest")
def suggest(payload: SuggestIn, db: Session = Depends(get_db)):
    cards = _board_cards(db, payload.board_id) if payload.board_id else []
    return service.suggest_labels_priority(f"{payload.title}. {payload.description}", cards)


@router.get("/boards/{board_id}/ai/search")
def semantic_search(board_id: int, q: str = Query(min_length=1), db: Session = Depends(get_db)):
    cards = [c for c in _board_cards(db, board_id) if not c.archived]
    return {"query": q, "results": service.semantic_search(q, cards),
            "model": "tfidf-cosine (lexical-semantic)"}


@router.post("/ai/duplicates")
def duplicates(payload: DuplicateIn, db: Session = Depends(get_db)):
    cards = _board_cards(db, payload.board_id)
    return {"duplicates": service.find_duplicates(
        payload.title, payload.description, cards, payload.exclude_card_id),
        "model": "tfidf-cosine"}


@router.post("/ai/predict-effort")
def predict_effort(payload: EffortIn):
    return service.predict_effort(payload.title, payload.description, payload.labels,
                                  payload.priority, payload.checklist_total)


@router.post("/ai/recommend-assignee")
def recommend_assignee(payload: AssigneeIn, db: Session = Depends(get_db)):
    cards = _board_cards(db, payload.board_id)
    text = f"{payload.title}. {payload.description} {payload.labels.replace(',', ' ')}"
    return service.recommend_assignee(text, cards)


@router.get("/boards/{board_id}/ai/analytics")
def analytics(board_id: int, db: Session = Depends(get_db)):
    return service.board_analytics(_get_board_or_404(db, board_id))


@router.post("/ai/sentiment")
def sentiment(payload: SentimentIn):
    return service.analyze_sentiment(payload.text)


@router.get("/cards/{card_id}/ai/comment-sentiment")
def comment_sentiment(card_id: int, db: Session = Depends(get_db)):
    card = _get_card_or_404(db, card_id)
    return {"comments": [
        {"comment_id": c.id, "author": c.author, **service.analyze_sentiment(c.body)}
        for c in card.comments
    ]}


@router.get("/boards/{board_id}/ai/flagged-comments")
def flagged_comments(board_id: int, db: Session = Depends(get_db)):
    out = []
    for card in _board_cards(db, board_id):
        for comment in card.comments:
            result = service.analyze_sentiment(comment.body)
            if result["flags"]:
                out.append({"card_id": card.id, "card_title": card.title,
                            "comment_id": comment.id, "author": comment.author,
                            "body": comment.body, **result})
    return {"flagged": out}


@router.post("/boards/{board_id}/ai/assistant")
def assistant(board_id: int, payload: AssistantIn, db: Session = Depends(get_db)):
    board = _get_board_or_404(db, board_id)
    provider = service.get_assistant()
    if payload.action == "summarize":
        return provider.summarize(board)
    if payload.action == "risks":
        return provider.risks(board)
    if payload.card_id is None:
        raise HTTPException(status_code=422, detail="breakdown needs card_id")
    return provider.breakdown(_get_card_or_404(db, payload.card_id))
