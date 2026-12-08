"""Draft-only integration regression. Run: python3 supabase/tests/esign_integrity_test.py.

Uses this draft's local API and removes all fixtures by deleting their test org.
Not a migration or seed; refuses non-loopback endpoints.
"""
import os
import uuid
import requests

BASE = "http://127.0.0.1:8001/rest/v1/"
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
HEADERS = {"apikey": KEY, "Authorization": "Bearer " + KEY, "Prefer": "return=representation"}


def call(method, path, body=None):
    return requests.request(method, BASE + path, json=body, headers=HEADERS, timeout=30)


def insert(table, body):
    response = call("POST", table, body)
    assert response.ok, (table, response.status_code)
    return response.json()[0]


def main():
    users = requests.get("http://127.0.0.1:8001/auth/v1/admin/users", headers=HEADERS, timeout=30)
    assert users.ok and users.json()["users"], "Requires a draft test user"
    creator = users.json()["users"][0]["id"]
    org = str(uuid.uuid4())
    insert("organizations", {"id": org, "name": "Disposable Integrity Regression", "slug": org})
    envelope_ids = []
    try:
        for state in ["draft", "sent", "in_progress", "completed", "declined", "voided", "expired"]:
            eid = str(uuid.uuid4())
            envelope_ids.append(eid)
            insert("esign_envelopes", {"id": eid, "organization_id": org, "created_by": creator, "title": "Disposable regression", "status": state, "source_pdf_path": f"{org}/envelopes/{eid}/original.pdf", "page_count": 1})
            recipient = insert("esign_recipients", {"envelope_id": eid, "organization_id": org, "name": "Test Signer", "email": "integrity@example.com"})
            insert("esign_fields", {"envelope_id": eid, "recipient_id": recipient["id"], "type": "signature", "page": 1, "x": 0.1, "y": 0.1, "width": 0.2, "height": 0.1})
            audit = insert("esign_events", {"envelope_id": eid, "recipient_id": recipient["id"], "event_type": "created"})
            assert call("DELETE", "esign_events?id=eq." + audit["id"]).status_code == 403
            assert call("PATCH", "esign_events?id=eq." + audit["id"], {"event_type": "signed"}).status_code == 403
            response = call("DELETE", "esign_envelopes?id=eq." + eid)
            if state == "draft":
                assert response.ok and len(response.json()) == 1
                assert call("GET", "esign_events?id=eq." + audit["id"]).json() == []
            else:
                assert response.status_code == 403, (state, response.status_code)
            print("PASS:", state, "direct deletion and append-only audit rules")
        removed = call("DELETE", "organizations?id=eq." + org)
        assert removed.ok and len(removed.json()) == 1, "Organization cascade failed"
        for table in ["esign_envelopes", "esign_recipients"]:
            assert call("GET", table + "?organization_id=eq." + org).json() == []
        for table in ["esign_fields", "esign_events"]:
            assert call("GET", table + "?envelope_id=in.(" + ",".join(envelope_ids) + ")").json() == []
        print("PASS: organization deletion cascades all seven envelope states and removes dependent evidence")
    finally:
        call("DELETE", "organizations?id=eq." + org)


if __name__ == "__main__":
    main()