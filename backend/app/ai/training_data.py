"""Seed training corpora for the local AI models.

These are small, hand-written example sets so the demo works on first run
with no external data or API key. At request time the classifiers are
retrained on this corpus *plus* the board's own cards, so every label /
priority / assignee a user sets (or corrects) becomes new training data —
a simple human-in-the-loop feedback loop.

Honesty note: this is a demo-scale corpus. The README explains how the
same pipeline scales to real labelled history.
"""

# (text, labels) — multi-label examples for auto-labeling.
LABEL_EXAMPLES: list[tuple[str, list[str]]] = [
    ("Fix the login button alignment on mobile", ["frontend", "bug"]),
    ("Checkout form validation errors are not shown", ["frontend", "payments", "bug"]),
    ("Add dark mode toggle to the settings page", ["frontend", "design"]),
    ("Redesign the empty board state illustration", ["design", "frontend"]),
    ("Improve page load speed with code splitting", ["frontend"]),
    ("Card drag and drop is broken in Safari", ["frontend", "bug"]),
    ("Add pagination to the orders API endpoint", ["backend"]),
    ("Refactor auth middleware token verification", ["backend", "security"]),
    ("Database query for board lists is slow, add an index", ["backend", "data"]),
    ("API returns 500 when creating a card with no title", ["backend", "bug"]),
    ("Add rate limiting to the public API", ["backend", "security"]),
    ("Cache board responses in Redis", ["backend"]),
    ("Set up CI pipeline for pull requests", ["devops"]),
    ("Docker image is too large, slim the base image", ["devops"]),
    ("Deploy fails on Render with a port error", ["devops", "bug"]),
    ("Add health check and uptime monitoring alerts", ["devops"]),
    ("Rotate leaked API keys and audit access logs", ["security"]),
    ("Hash passwords with bcrypt and add password reset", ["security", "backend"]),
    ("Fix XSS vulnerability in comment rendering", ["security", "frontend", "bug"]),
    ("Add two factor authentication for admins", ["security", "backend"]),
    ("Write onboarding docs for new contributors", ["docs"]),
    ("Update the API reference with new endpoints", ["docs", "backend"]),
    ("Document the deployment process in the README", ["docs", "devops"]),
    ("Stripe webhook fails to confirm payment", ["payments", "bug", "backend"]),
    ("Add refund flow to the billing page", ["payments", "frontend"]),
    ("Invoice PDF generation for subscriptions", ["payments", "backend"]),
    ("Checkout total is wrong when a coupon is applied", ["payments", "bug"]),
    ("Build a churn prediction model with XGBoost", ["data", "ml"]),
    ("Train a classifier to auto label support tickets", ["ml", "data"]),
    ("Add semantic search with embeddings over cards", ["ml", "backend"]),
    ("Evaluate the recommendation model offline with precision at k", ["ml", "data"]),
    ("Clean and deduplicate the training dataset", ["data", "ml"]),
    ("Dashboard chart for weekly active users", ["data", "frontend"]),
    ("Export board analytics to CSV", ["data", "backend"]),
    ("Push notifications for due date reminders on mobile", ["mobile", "frontend"]),
    ("App crashes on Android when opening a board", ["mobile", "bug"]),
    ("Offline sync for the mobile app", ["mobile", "backend"]),
    ("Login redirect loop after signing in", ["bug", "frontend"]),
    ("Users cannot reset their password from the email link", ["bug", "security"]),
    ("Design new logo and brand colors", ["design"]),
    ("User research interviews for the onboarding flow", ["design"]),
    ("Accessibility audit: keyboard navigation and contrast", ["frontend", "design"]),
    ("Migrate database from SQLite to PostgreSQL", ["backend", "devops", "data"]),
    ("Back up the production database nightly", ["devops", "data"]),
    ("Fine tune the sentiment model on comment data", ["ml"]),
    ("A/B test the new pricing page", ["frontend", "data"]),
]

# (text, priority) — urgency language drives the priority classifier.
PRIORITY_EXAMPLES: list[tuple[str, str]] = [
    ("Production is down, checkout is broken for all users", "high"),
    ("Urgent: security vulnerability leaking user data", "high"),
    ("Payment failures blocking customers right now", "high"),
    ("Critical bug crashes the app on launch", "high"),
    ("Deadline tomorrow, client demo depends on this fix", "high"),
    ("Data loss in the migration, restore immediately", "high"),
    ("Login is broken, nobody can sign in", "high"),
    ("Fix the broken deploy before the release today", "high"),
    ("Add pagination to the orders API", "medium"),
    ("Refactor the auth middleware for testability", "medium"),
    ("Improve search ranking quality", "medium"),
    ("Add export to CSV for board reports", "medium"),
    ("Update dependencies to the latest minor versions", "medium"),
    ("Add keyboard shortcuts for power users", "medium"),
    ("Write tests for the card move endpoint", "medium"),
    ("Nice to have: custom board backgrounds", "low"),
    ("Someday explore a mobile app prototype", "low"),
    ("Tweak the footer spacing when there is time", "low"),
    ("Rename the settings tab for clarity", "low"),
    ("Explore ideas for a future redesign", "low"),
    ("Clean up old feature flags eventually", "low"),
    ("Add a tooltip explaining the priority pills", "low"),
]

# (text, sentiment) — comment tone classifier.
SENTIMENT_EXAMPLES: list[tuple[str, str]] = [
    ("This is still broken, I am so frustrated, third time reporting it", "frustrated"),
    ("Why does this keep failing? Very annoying and wasting my time", "frustrated"),
    ("I am fed up, the deploy broke again and nobody responded", "frustrated"),
    ("Terrible experience, the form loses my data every time", "frustrated"),
    ("Blocked on the API keys, cannot proceed until infra responds", "blocked"),
    ("Waiting on design approval before I can start this", "blocked"),
    ("Stuck because the staging database is down", "blocked"),
    ("Cannot continue, dependency on the payments team is not ready", "blocked"),
    ("Urgent, client is waiting and the deadline is today", "urgent"),
    ("Please fix ASAP, production users are affected now", "urgent"),
    ("Escalating: this needs attention immediately before launch", "urgent"),
    ("Great work, the new board view looks fantastic", "positive"),
    ("Thanks, that fix worked perfectly, appreciate it", "positive"),
    ("Love the dark mode, really nice polish", "positive"),
    ("Validation copy is ready in the design file", "neutral"),
    ("Moved this to In Review for a second look", "neutral"),
    ("Added the checklist items we discussed", "neutral"),
    ("The API returns twenty items per page by default", "neutral"),
]

# Words that signal complexity for the effort model.
COMPLEXITY_KEYWORDS = [
    "migration", "refactor", "integration", "real-time", "realtime", "sync",
    "authentication", "security", "payment", "model", "pipeline", "cache",
    "offline", "websocket", "distributed", "encryption",
]
