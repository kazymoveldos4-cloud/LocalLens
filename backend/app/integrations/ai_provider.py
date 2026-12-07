"""Provider contracts. Services retain retrieval, validation and persistence ownership."""

from collections.abc import AsyncIterator, Callable
from typing import Protocol


class GuideProvider(Protocol):
    def stream(
        self,
        owner: str,
        payload: dict,
        allowed: set[str],
        *,
        max_attempts: int | None = None,
        on_output: Callable | None = None,
    ) -> AsyncIterator[dict]: ...


class VisionProvider(Protocol):
    async def analyze(
        self,
        owner: str,
        image: bytes,
        hint: str,
        *,
        max_attempts: int | None = None,
        on_output: Callable | None = None,
    ): ...
