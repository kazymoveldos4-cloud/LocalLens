"""Mock database transport for repository/API tests. Real SQL is tested in PGlite."""

from copy import deepcopy
from types import SimpleNamespace
from uuid import UUID, uuid4

from postgrest.exceptions import APIError

NOW = "2026-11-24T00:00:00Z"


def fail(code):
    raise APIError({"code": code, "message": "PRIVATE database details", "details": "", "hint": ""})


class HistoryDB:
    def __init__(self):
        self.rows = {}
        self.messages = {}
        self.calls = []
        self.missing = False
        self.commit_fail = False
        self.lost_ack = False

    def session(self, owner):
        from app.core.auth import AuthenticatedSession

        db = self

        class Client:
            def table(self, name):
                return Query(db, owner, name)

            def rpc(self, name, args):
                return SimpleNamespace(execute=lambda: db.rpc(owner, name, args))

        return AuthenticatedSession(UUID(owner), Client())

    def rpc(self, owner, name, args):
        self.calls.append((name, deepcopy(args)))
        if self.missing:
            fail("PGRST202")
        key = args["p_id"]
        row = self.rows.get(key)
        if not row or row["user_id"] != owner:
            if name == "ai_release_generation":
                return SimpleNamespace(data=None)
            fail("42501")
        if name == "ai_release_generation":
            if row["generation_id"] == args["p_generation"]:
                row["generation_id"] = None
            return SimpleNamespace(data=None)
        if args["p_version"] != row["version"]:
            fail("40001")
        if name == "ai_claim_generation":
            if row["generation_id"]:
                fail("40001")
            if args["p_regenerate"] and (
                len(self.messages[key]) < 2 or self.messages[key][-2]["text"] != args["p_message"]
            ):
                fail("40001")
            row["generation_id"] = args["p_generation"]
            return SimpleNamespace(
                data={"id": key, "generation_id": args["p_generation"], "version": row["version"]}
            )
        assert name == "ai_complete_generation"
        if self.commit_fail:
            fail("08006")
        if row["generation_id"] != args["p_generation"]:
            fail("40001")
        old = self.messages[key][:-2] if args["p_regenerate"] else self.messages[key]
        self.messages[key] = old + [
            {
                "id": str(uuid4()),
                "conversation_id": key,
                "user_id": owner,
                "role": role,
                "text": text,
                "result": result,
                "message_order": len(old) + i + 1,
                "created_at": NOW,
            }
            for i, (role, text, result) in enumerate(
                [
                    ("user", args["p_message"], None),
                    ("assistant", args["p_result"]["answer"], deepcopy(args["p_result"])),
                ]
            )
        ]
        row["version"] += 1
        row["generation_id"] = None
        if self.lost_ack:
            fail("08006")
        return SimpleNamespace(data={"id": key, "version": row["version"]})


class Query:
    def __init__(self, db, owner, name):
        self.db, self.owner, self.name = db, owner, name
        self.filters = []
        self.action = "select"
        self.body = None

    def select(self, *args, **kwargs):
        return self

    def eq(self, k, v):
        self.filters.append((k, v))
        return self

    def order(self, *args, **kwargs):
        return self

    def limit(self, *args):
        return self

    def range(self, *args):
        return self

    def insert(self, body):
        self.action = "insert"
        self.body = body
        return self

    def update(self, body):
        self.action = "update"
        self.body = body
        return self

    def delete(self):
        self.action = "delete"
        return self

    def execute(self):
        self.db.calls.append((self.name, self.action, deepcopy(self.filters)))
        if self.db.missing:
            fail("PGRST205")
        if self.action == "insert":
            assert self.body["user_id"] == self.owner
            key = str(uuid4())
            row = {
                **self.body,
                "id": key,
                "created_at": NOW,
                "updated_at": NOW,
                "version": 0,
                "generation_id": None,
            }
            self.db.rows[key] = row
            self.db.messages[key] = []
            return SimpleNamespace(data=[deepcopy(row)])
        assert ("user_id", self.owner) in self.filters, "Backend omitted owner filter"
        source = (
            list(self.db.rows.values())
            if self.name == "ai_conversations"
            else [m for rows in self.db.messages.values() for m in rows]
        )
        rows = [
            r
            for r in source
            if r["user_id"] == self.owner and all(r.get(k) == v for k, v in self.filters)
        ]
        if self.action == "update":
            for row in rows:
                row.update(self.body)
        if self.action == "delete":
            for row in rows:
                self.db.rows.pop(row["id"])
                self.db.messages.pop(row["id"])
        return SimpleNamespace(data=deepcopy(rows), count=len(rows))
