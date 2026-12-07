"""Persistent, request-scoped Supabase history. No memory fallback or admin keys."""

from dataclasses import dataclass
from uuid import UUID, uuid4

from fastapi import HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from app.core.database import database_errors
from app.modules.ai_guide.context import build_context
from app.modules.ai_guide.schemas import MessageInput, StoredAnswer

FIELDS = "id,user_id,title,created_at,updated_at,version"


class ConversationRow(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: UUID
    user_id: UUID
    title: str = Field(min_length=1, max_length=100)
    created_at: AwareDatetime
    updated_at: AwareDatetime
    version: int = Field(ge=0)


class StoredMessage(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: UUID
    conversation_id: UUID
    user_id: UUID
    role: str
    text: str = Field(min_length=1, max_length=12000)
    result: StoredAnswer | None = None
    message_order: int = Field(ge=1, le=1000)
    created_at: AwareDatetime

    @model_validator(mode="after")
    def valid_turn(self):
        if self.role not in {"user", "assistant"}:
            raise ValueError("Invalid role")
        if self.role == "user" and (self.result is not None or len(self.text) > 2000):
            raise ValueError("Invalid user message")
        if self.role == "assistant" and (
            self.result is None
            or self.result.answer != self.text
            or self.result.conversation_id != self.conversation_id
        ):
            raise ValueError("Invalid assistant message")
        if self.role == "user":
            MessageInput.no_credentials(self.text)
        return self


@dataclass(frozen=True)
class Claim:
    generation_id: str
    version: int


class Conversations:
    def __init__(self, session):
        self.client = session.client
        self.owner = str(session.user_id)

    def listing(self):
        with database_errors():
            rows = (
                self.client.table("ai_conversations")
                .select(FIELDS)
                .eq("user_id", self.owner)
                .order("updated_at", desc=True)
                .limit(200)
                .execute()
                .data
            )
            return [self._row(row) for row in rows]

    def _row(self, raw):
        row = ConversationRow.model_validate(raw)
        if str(row.user_id) != self.owner:
            raise HTTPException(403, "Conversation access denied")
        return row.model_dump(mode="json", exclude={"user_id"})

    def document(self, key):
        with database_errors():
            rows = (
                self.client.table("ai_conversations")
                .select(FIELDS)
                .eq("id", str(key))
                .eq("user_id", self.owner)
                .limit(1)
                .execute()
                .data
            )
            if not rows:
                raise HTTPException(404, "Conversation not found")
            result = self._row(rows[0])
            messages = (
                self.client.table("ai_messages")
                .select("id,conversation_id,user_id,role,text,result,message_order,created_at")
                .eq("conversation_id", str(key))
                .eq("user_id", self.owner)
                .order("message_order")
                .range(0, 999)
                .execute()
                .data
            )
            result["messages"] = []
            for raw in messages:
                m = StoredMessage.model_validate(raw)
                if str(m.user_id) != self.owner or str(m.conversation_id) != str(key):
                    raise HTTPException(403, "Message access denied")
                result["messages"].append(
                    m.model_dump(mode="json", exclude={"user_id", "conversation_id"})
                )
            return result

    def begin(self, data):
        with database_errors():
            if data.conversation_id:
                doc = self.document(data.conversation_id)
            else:
                count = (
                    self.client.table("ai_conversations")
                    .select("id", count="exact", head=True)
                    .eq("user_id", self.owner)
                    .execute()
                    .count
                )
                if count is not None and count >= 200:
                    raise HTTPException(429, "Conversation storage limit reached")
                rows = (
                    self.client.table("ai_conversations")
                    .insert({"user_id": self.owner, "title": data.message[:100]})
                    .execute()
                    .data
                )
                if len(rows) != 1:
                    raise HTTPException(503, "Conversation creation not confirmed")
                doc = {**self._row(rows[0]), "messages": []}
            key = doc["id"]
            claim = Claim(str(uuid4()), doc["version"])
            args = {
                "p_id": key,
                "p_generation": claim.generation_id,
                "p_version": claim.version,
                "p_message": data.message,
                "p_regenerate": data.regenerate,
            }
            response = self.client.rpc("ai_claim_generation", args).execute().data
            if response != {
                "id": key,
                "generation_id": claim.generation_id,
                "version": claim.version,
            }:
                raise HTTPException(503, "Invalid history generation claim")
            history = doc["messages"][:-2] if data.regenerate else doc["messages"]
            return key, build_context(history), claim

    def finish(self, key, data, result, claim):
        with database_errors():
            checked = StoredAnswer.model_validate(result)
            if str(checked.conversation_id) != str(key):
                raise HTTPException(422, "Invalid conversation reference")
            row = (
                self.client.rpc(
                    "ai_complete_generation",
                    {
                        "p_id": str(key),
                        "p_generation": claim.generation_id,
                        "p_version": claim.version,
                        "p_message": data.message,
                        "p_result": checked.model_dump(mode="json"),
                        "p_regenerate": data.regenerate,
                    },
                )
                .execute()
                .data
            )
            if row != {"id": str(key), "version": claim.version + 1}:
                raise HTTPException(503, "History commit not confirmed")

    def release(self, key, claim):
        with database_errors():
            self.client.rpc(
                "ai_release_generation",
                {
                    "p_id": str(key),
                    "p_generation": claim.generation_id,
                },
            ).execute()

    def rename(self, key, title):
        with database_errors():
            from datetime import datetime, timezone

            rows = (
                self.client.table("ai_conversations")
                .update({"title": title, "updated_at": datetime.now(timezone.utc).isoformat()})
                .eq("id", str(key))
                .eq("user_id", self.owner)
                .execute()
                .data
            )
            if not rows:
                raise HTTPException(404, "Conversation not found")
            self._row(rows[0])

    def delete(self, key):
        with database_errors():
            rows = (
                self.client.table("ai_conversations")
                .delete()
                .eq("id", str(key))
                .eq("user_id", self.owner)
                .execute()
                .data
            )
            if not rows:
                raise HTTPException(404, "Conversation not found")
            self._row(rows[0])
