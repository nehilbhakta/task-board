def _make_card(client, todo, **kwargs):
    payload = {"title": "Detail card", **kwargs}
    return client.post(f"/api/lists/{todo['id']}/cards", json=payload).json()


def test_assignee_and_archive_roundtrip(client, board_with_lists):
    board, todo, _ = board_with_lists
    card = _make_card(client, todo, assignee="Priya Shah")
    assert card["assignee"] == "Priya Shah" and card["archived"] is False

    archived = client.patch(f"/api/cards/{card['id']}", json={"archived": True}).json()
    assert archived["archived"] is True
    # Archived cards are excluded from the default search, included on request.
    assert client.get(f"/api/boards/{board['id']}/cards").json() == []
    found = client.get(f"/api/boards/{board['id']}/cards", params={"archived": "true"}).json()
    assert [c["id"] for c in found] == [card["id"]]

    restored = client.patch(f"/api/cards/{card['id']}", json={"archived": False}).json()
    assert restored["archived"] is False


def test_checklist_progress_and_detail(client, board_with_lists):
    _, todo, _ = board_with_lists
    card = _make_card(client, todo)
    first = client.post(f"/api/cards/{card['id']}/checklist", json={"title": "Step one"})
    assert first.status_code == 201
    second = client.post(f"/api/cards/{card['id']}/checklist", json={"title": "Step two"}).json()

    toggled = client.patch(f"/api/checklist/{first.json()['id']}", json={"done": True}).json()
    assert toggled["done"] is True

    detail = client.get(f"/api/cards/{card['id']}/detail").json()
    assert detail["checklist_total"] == 2 and detail["checklist_done"] == 1
    assert [i["title"] for i in detail["checklist_items"]] == ["Step one", "Step two"]

    assert client.delete(f"/api/checklist/{second['id']}").status_code == 204
    detail = client.get(f"/api/cards/{card['id']}/detail").json()
    assert detail["checklist_total"] == 1


def test_comments_and_activity_log(client, board_with_lists):
    _, todo, done = board_with_lists
    card = _make_card(client, todo)
    comment = client.post(
        f"/api/cards/{card['id']}/comments",
        json={"author": "Marcus Lee", "body": "On it today."},
    )
    assert comment.status_code == 201
    client.post(f"/api/cards/{card['id']}/move", json={"list_id": done["id"], "position": 0})

    detail = client.get(f"/api/cards/{card['id']}/detail").json()
    assert detail["comment_count"] == 1
    assert detail["comments"][0]["body"] == "On it today."
    actions = [a["action"] for a in detail["activities"]]
    assert "Card created" in actions
    assert "Comment added" in actions
    assert "Moved to Done" in actions

    assert client.delete(f"/api/comments/{comment.json()['id']}").status_code == 204
    assert client.get(f"/api/cards/{card['id']}/detail").json()["comment_count"] == 0


def test_detail_404(client):
    assert client.get("/api/cards/9999/detail").status_code == 404
    assert client.post("/api/cards/9999/comments", json={"body": "hi"}).status_code == 404
