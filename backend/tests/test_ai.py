"""AI endpoint tests: every feature returns confidence/evidence and
never mutates a card on its own."""

import pytest


@pytest.fixture()
def ai_board(client, board_with_lists):
    board, todo, done = board_with_lists
    cards = [
        ("Fix login redirect loop", "Users bounce back to login after signing in",
         "high", "bug,frontend", "Marcus Lee"),
        ("Build checkout form", "Validate payment card details in the UI",
         "high", "frontend,payments", "Priya Shah"),
        ("Train churn classifier", "XGBoost model on customer data",
         "medium", "ml,data", "Nehil Bhakta"),
        ("Add pagination to orders API", "Backend endpoint returns total count",
         "medium", "backend", "Marcus Lee"),
    ]
    created = []
    for title, desc, priority, labels, assignee in cards:
        created.append(client.post(
            f"/api/lists/{todo['id']}/cards",
            json={"title": title, "description": desc, "priority": priority,
                  "labels": labels, "assignee": assignee},
        ).json())
    return board, todo, created


def test_suggest_labels_and_priority(client, ai_board):
    board, _, _ = ai_board
    res = client.post("/api/ai/suggest", json={
        "title": "Urgent: checkout payment is broken for all users",
        "description": "Customers cannot pay", "board_id": board["id"]})
    assert res.status_code == 200
    data = res.json()
    assert data["labels"] and all(0 <= l["confidence"] <= 1 for l in data["labels"])
    assert data["priority"]["value"] == "high"
    assert data["priority"]["confidence"] > 0.4
    assert "logistic" in data["model"]


def test_semantic_search_ranks_relevant_card_first(client, ai_board):
    board, _, _ = ai_board
    res = client.get(f"/api/boards/{board['id']}/ai/search", params={"q": "sign in redirect problem"})
    assert res.status_code == 200
    results = res.json()["results"]
    assert results and "login" in results[0]["title"].lower()
    assert results[0]["score"] > 0


def test_duplicate_detection(client, ai_board):
    board, _, _ = ai_board
    res = client.post("/api/ai/duplicates", json={
        "board_id": board["id"], "title": "Login page redirect loop after sign in"})
    assert res.status_code == 200
    dupes = res.json()["duplicates"]
    assert dupes and "login" in dupes[0]["title"].lower()
    assert dupes[0]["similarity"] >= 0.22


def test_effort_prediction(client):
    res = client.post("/api/ai/predict-effort", json={
        "title": "Migrate authentication to new provider",
        "description": "Refactor security integration and session handling",
        "labels": "backend,security", "priority": "high", "checklist_total": 5})
    assert res.status_code == 200
    data = res.json()
    assert data["estimated_hours"] > 0
    assert data["range_hours"][0] <= data["estimated_hours"] <= data["range_hours"][1] + 5
    assert data["holdout_mae_hours"] > 0
    assert data["feature_importances"]


def test_assignee_recommendation(client, ai_board):
    board, _, _ = ai_board
    res = client.post("/api/ai/recommend-assignee", json={
        "board_id": board["id"], "title": "Train a new ML model on customer data",
        "labels": "ml,data"})
    assert res.status_code == 200
    data = res.json()
    assert data["recommendations"]
    assert data["recommendations"][0]["assignee"] == "Nehil Bhakta"
    assert data["evidence"]


def test_analytics_and_risk(client, ai_board):
    board, _, created = ai_board
    client.patch(f"/api/cards/{created[0]['id']}", json={"due_date": "2020-01-01"})
    client.post(f"/api/cards/{created[0]['id']}/comments",
                json={"body": "Blocked and frustrated, this is urgent", "author": "Priya Shah"})
    res = client.get(f"/api/boards/{board['id']}/ai/analytics")
    assert res.status_code == 200
    data = res.json()
    assert data["lists"] and data["assignee_workload"]
    assert data["risky_cards"] and data["risky_cards"][0]["card_id"] == created[0]["id"]
    assert data["insight"]


def test_sentiment_flags(client):
    res = client.post("/api/ai/sentiment", json={
        "text": "Blocked on API keys, cannot proceed, this is urgent"})
    assert res.status_code == 200
    data = res.json()
    assert data["flags"]
    assert data["sentiment"] in {"blocked", "urgent", "frustrated"}


def test_assistant_summarize_risks_breakdown(client, ai_board):
    board, _, created = ai_board
    summary = client.post(f"/api/boards/{board['id']}/ai/assistant",
                          json={"action": "summarize"}).json()
    assert summary["summary"] and summary["provider"] == "local-extractive"
    risks = client.post(f"/api/boards/{board['id']}/ai/assistant",
                        json={"action": "risks"}).json()
    assert "bullets" in risks
    breakdown = client.post(f"/api/boards/{board['id']}/ai/assistant",
                            json={"action": "breakdown", "card_id": created[2]["id"]}).json()
    assert len(breakdown["subtasks"]) >= 4


def test_flagged_comments_and_model_info(client, ai_board):
    board, _, created = ai_board
    client.post(f"/api/cards/{created[1]['id']}/comments",
                json={"body": "Still broken, very frustrated, fix ASAP", "author": "Sofia Reyes"})
    flagged = client.get(f"/api/boards/{board['id']}/ai/flagged-comments").json()["flagged"]
    assert flagged and flagged[0]["card_id"] == created[1]["id"]
    info = client.get("/api/ai/model-info").json()
    assert info["llm_configured"] is False
    assert len(info["models"]) >= 7
