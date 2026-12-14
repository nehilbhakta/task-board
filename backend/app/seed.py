"""Seed one demo board. Run: python -m app.seed (from backend/)."""

from datetime import date, timedelta

from .database import Base, SessionLocal, engine
from .models import Activity, Board, BoardList, Card, ChecklistItem, Comment

# (title, description, priority, labels, due_day_offset, assignee)
# Deliberately varied so the AI features have signal on first run:
# specialised assignees, a near-duplicate pair (login redirect), an
# overdue high-priority card, and ML/data work for the classifiers.
SAMPLES = {
    "Backlog": [
        ("Add dark mode toggle", "Persist the theme choice and respect the system preference on first load.", "low", "frontend,design", 14, "Priya Shah"),
        ("Write onboarding docs for new contributors", "Cover setup, branching, and how to run tests locally.", "low", "docs", 21, "Sofia Reyes"),
        ("Train a classifier to auto-label incoming cards", "TF-IDF plus logistic regression; measure precision and recall on held-out cards.", "medium", "ml,data", 18, "Nehil Bhakta"),
        ("Explore semantic search over card titles", "Embeddings and cosine similarity so search matches meaning, not just keywords.", "medium", "ml,backend", 25, "Nehil Bhakta"),
    ],
    "In Progress": [
        ("Build the checkout form", "Validate card details client-side and show clear errors before submitting.", "high", "frontend,payments", 5, "Priya Shah"),
        ("Add pagination to the orders API", "Default to 20 items per page and return total count in the response.", "medium", "backend", 7, "Marcus Lee"),
        ("Fix login redirect loop after signing in", "Users bounce between the login page and dashboard after authentication.", "high", "bug,frontend,security", -2, "Marcus Lee"),
        ("Stripe webhook fails to confirm payment", "Checkout succeeds but the order stays unpaid because the webhook errors.", "high", "payments,bug,backend", 1, "Sofia Reyes"),
    ],
    "In Review": [
        ("Refactor the auth middleware", "Split token verification out of the route handlers so it can be tested alone.", "medium", "backend,security", 3, "Marcus Lee"),
        ("Login page redirects in a loop after sign in", "Reported by two users: sign-in succeeds, then the app sends them back to login.", "high", "bug,frontend", 2, "Priya Shah"),
        ("Dashboard chart for weekly active users", "Aggregate signups and active users by week for the analytics page.", "medium", "data,frontend", 6, "Sofia Reyes"),
    ],
    "Done": [
        ("Set up CI for pull requests", "Run lint, tests, and the frontend build on every pull request.", "medium", "devops", -2, "Marcus Lee"),
        ("Design the empty board state", "Show a helpful first-run message instead of a blank page.", "low", "design,frontend", -9, "Priya Shah"),
        ("Clean and deduplicate the training dataset", "Remove duplicate rows and normalise label names before model training.", "medium", "data,ml", -5, "Nehil Bhakta"),
    ],
}


def main() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(Board).first():
            print("Database already has a board; skipping seed.")
            return
        board = Board(title="Product Launch", description="Planning board for the next release of our web app.")
        db.add(board)
        db.flush()
        today = date.today()
        seeded_cards = []
        for list_position, (list_title, cards) in enumerate(SAMPLES.items()):
            board_list = BoardList(board_id=board.id, title=list_title, position=list_position)
            db.add(board_list)
            db.flush()
            for card_position, (title, description, priority, labels, day_offset, assignee) in enumerate(cards):
                card = Card(
                        list_id=board_list.id,
                        title=title,
                        description=description,
                        priority=priority,
                        due_date=today + timedelta(days=day_offset),
                        labels=labels,
                        position=card_position,
                        assignee=assignee,
                )
                db.add(card)
                seeded_cards.append(card)
        db.flush()
        for card in seeded_cards:
            db.add(Activity(card_id=card.id, action="Card created"))
        if seeded_cards:
            focus = seeded_cards[4] if len(seeded_cards) > 4 else seeded_cards[0]
            for pos, (title, done) in enumerate([
                ("Sketch the form layout", True),
                ("Add client-side validation", True),
                ("Wire up error states", False),
                ("Test with a declined card", False),
            ]):
                db.add(ChecklistItem(card_id=focus.id, title=title, done=done, position=pos))
            db.add(Comment(card_id=focus.id, author="Priya Shah", body="Validation copy is ready in the design file — shout if the error states need anything else."))
            db.add(Activity(card_id=focus.id, action="Comment added"))
        # Comments that exercise sentiment / urgency flagging.
        by_title = {c.title: c for c in seeded_cards}
        webhook = by_title.get("Stripe webhook fails to confirm payment")
        if webhook:
            db.add(Comment(card_id=webhook.id, author="Sofia Reyes",
                           body="Blocked on Stripe test keys from infra — cannot verify the webhook fix until they respond. This is urgent, checkout is affected."))
            db.add(Activity(card_id=webhook.id, action="Comment added"))
        login = by_title.get("Fix login redirect loop after signing in")
        if login:
            db.add(Comment(card_id=login.id, author="Priya Shah",
                           body="This is still broken for the third time, users are frustrated and I keep getting pinged about it."))
            db.add(Activity(card_id=login.id, action="Comment added"))
        db.commit()
        print(f"Seeded board '{board.title}' with {sum(len(v) for v in SAMPLES.values())} cards.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
