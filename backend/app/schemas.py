from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class BoardCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = ""


class BoardUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = None


class ListCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class ListUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    position: Optional[int] = None


class CardCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    priority: str = "medium"
    due_date: Optional[date] = None
    labels: str = ""
    assignee: str = ""


class CardUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = None
    priority: Optional[str] = None
    due_date: Optional[date] = None
    labels: Optional[str] = None
    assignee: Optional[str] = None
    archived: Optional[bool] = None


class ChecklistItemCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)


class ChecklistItemUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=300)
    done: Optional[bool] = None


class ChecklistItemOut(BaseModel):
    id: int
    card_id: int
    title: str
    done: bool
    position: int
    model_config = ConfigDict(from_attributes=True)


class CommentCreate(BaseModel):
    body: str = Field(min_length=1, max_length=5000)
    author: str = "Nehil"


class CommentOut(BaseModel):
    id: int
    card_id: int
    author: str
    body: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class ActivityOut(BaseModel):
    id: int
    card_id: int
    action: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class CardMove(BaseModel):
    list_id: int
    position: int = 0


class CardOut(BaseModel):
    id: int
    list_id: int
    title: str
    description: str
    priority: str
    due_date: Optional[date]
    labels: str
    position: int
    assignee: str = ""
    archived: bool = False
    checklist_total: int = 0
    checklist_done: int = 0
    comment_count: int = 0

    model_config = ConfigDict(from_attributes=True)


class CardDetailOut(CardOut):
    checklist_items: list[ChecklistItemOut] = []
    comments: list[CommentOut] = []
    activities: list[ActivityOut] = []


class ListOut(BaseModel):
    id: int
    board_id: int
    title: str
    position: int
    cards: list[CardOut] = []

    model_config = ConfigDict(from_attributes=True)


class BoardOut(BaseModel):
    id: int
    title: str
    description: str
    lists: list[ListOut] = []

    model_config = ConfigDict(from_attributes=True)
