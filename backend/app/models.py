from datetime import datetime, timezone

from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from .database import Base


class Board(Base):
    __tablename__ = "boards"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, default="")
    lists = relationship("BoardList", back_populates="board", cascade="all, delete-orphan", order_by="BoardList.position")


class BoardList(Base):
    __tablename__ = "lists"

    id = Column(Integer, primary_key=True, index=True)
    board_id = Column(Integer, ForeignKey("boards.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    position = Column(Integer, default=0, nullable=False)
    board = relationship("Board", back_populates="lists")
    cards = relationship("Card", back_populates="list", cascade="all, delete-orphan", order_by="Card.position")


class Card(Base):
    __tablename__ = "cards"

    id = Column(Integer, primary_key=True, index=True)
    list_id = Column(Integer, ForeignKey("lists.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, default="")
    priority = Column(String(20), default="medium", nullable=False)  # low | medium | high
    due_date = Column(Date, nullable=True)
    labels = Column(String(500), default="")  # comma-separated, kept simple and portable
    position = Column(Integer, default=0, nullable=False)
    assignee = Column(String(120), default="", nullable=False)
    archived = Column(Boolean, default=False, nullable=False)
    list = relationship("BoardList", back_populates="cards")
    checklist_items = relationship("ChecklistItem", back_populates="card", cascade="all, delete-orphan", order_by="ChecklistItem.position")
    comments = relationship("Comment", back_populates="card", cascade="all, delete-orphan", order_by="Comment.created_at")
    activities = relationship("Activity", back_populates="card", cascade="all, delete-orphan", order_by="Activity.created_at.desc()")

    @property
    def checklist_total(self) -> int:
        return len(self.checklist_items)

    @property
    def checklist_done(self) -> int:
        return sum(1 for item in self.checklist_items if item.done)

    @property
    def comment_count(self) -> int:
        return len(self.comments)


def _utcnow():
    return datetime.now(timezone.utc)


class ChecklistItem(Base):
    __tablename__ = "checklist_items"
    id = Column(Integer, primary_key=True, index=True)
    card_id = Column(Integer, ForeignKey("cards.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(300), nullable=False)
    done = Column(Boolean, default=False, nullable=False)
    position = Column(Integer, default=0, nullable=False)
    card = relationship("Card", back_populates="checklist_items")


class Comment(Base):
    __tablename__ = "comments"
    id = Column(Integer, primary_key=True, index=True)
    card_id = Column(Integer, ForeignKey("cards.id", ondelete="CASCADE"), nullable=False, index=True)
    author = Column(String(120), default="Nehil", nullable=False)
    body = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False)
    card = relationship("Card", back_populates="comments")


class Activity(Base):
    __tablename__ = "activities"
    id = Column(Integer, primary_key=True, index=True)
    card_id = Column(Integer, ForeignKey("cards.id", ondelete="CASCADE"), nullable=False, index=True)
    action = Column(String(300), nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False)
    card = relationship("Card", back_populates="activities")
