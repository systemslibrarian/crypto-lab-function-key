"""Independent standard-library model of the Function Key Challenge contract.

The browser is the cryptographic implementation: it answers each request by
running ABDP15 KeyDer/Decrypt over ristretto255.  This downloadable model keeps
the same public interface, budgets, validation, and exact integer semantics so
students can develop without a browser.  It is not a production FE library.
"""

from __future__ import annotations

import secrets
from collections.abc import Iterable, Iterator

DIMENSION = 4
ENTRY_MIN = -9
ENTRY_MAX = 9
QUERY_LIMIT = 4
INFO_LIMIT = 1


def _validate_vector(raw: object) -> tuple[int, ...]:
    if not isinstance(raw, (list, tuple)) or len(raw) != DIMENSION:
        raise TypeError(f"oracle.request(y) needs exactly {DIMENSION} coordinates")
    values = tuple(raw)
    for index, value in enumerate(values):
        if isinstance(value, bool) or not isinstance(value, int):
            raise TypeError(f"oracle.request(y): coordinate {index} must be an integer")
        if not ENTRY_MIN <= value <= ENTRY_MAX:
            raise ValueError(
                f"oracle.request(y): coordinate {index} must be from "
                f"{ENTRY_MIN} through {ENTRY_MAX}"
            )
    return values


def decode_signed(answer: bytes) -> tuple[int, ...]:
    if not isinstance(answer, bytes) or len(answer) != DIMENSION:
        raise TypeError(f"recover must return exactly {DIMENSION} bytes")
    return tuple(value if value < 128 else value - 256 for value in answer)


def encode_signed(values: Iterable[int]) -> bytes:
    return bytes(value & 0xFF for value in values)


def dot(left: Iterable[int], right: Iterable[int]) -> int:
    left_values = tuple(left)
    right_values = tuple(right)
    if len(left_values) != len(right_values):
        raise ValueError("inner-product vectors must have equal length")
    return sum(a * b for a, b in zip(left_values, right_values, strict=True))


class Oracle:
    """One fresh recovery game. Construct a new instance for every trial."""

    def __init__(self, coordinates: Iterable[int] | None = None) -> None:
        supplied: Iterator[int] | None = iter(coordinates) if coordinates is not None else None
        hidden = tuple(
            next(supplied) if supplied is not None else secrets.randbelow(19) + ENTRY_MIN
            for _ in range(DIMENSION)
        )
        if any(
            isinstance(value, bool)
            or not isinstance(value, int)
            or not ENTRY_MIN <= value <= ENTRY_MAX
            for value in hidden
        ):
            raise ValueError("challenge coordinate is outside the documented range")
        self._hidden = hidden
        self._info_calls = 0
        self._request_calls = 0
        self._ended = False
        self._issued: list[tuple[tuple[int, ...], int]] = []

    def _ensure_live(self) -> None:
        if self._ended:
            raise RuntimeError("This game has ended after an oracle error")

    def info(self) -> dict[str, int | str]:
        self._ensure_live()
        self._info_calls += 1
        if self._info_calls > INFO_LIMIT:
            self._ended = True
            raise RuntimeError("This game allows info exactly once")
        return {
            "n": DIMENSION,
            "coordinate_min": ENTRY_MIN,
            "coordinate_max": ENTRY_MAX,
            "query_limit": QUERY_LIMIT,
            "result_encoding": "n signed one-byte coordinates in two's-complement order",
        }

    def request(self, raw: object) -> int:
        self._ensure_live()
        # Charge before validation so malformed and duplicate calls cost the
        # same as successful calls, exactly as in the browser game kit.
        self._request_calls += 1
        if self._request_calls > QUERY_LIMIT:
            self._ended = True
            raise RuntimeError(f"Over budget: this game allows {QUERY_LIMIT} requests")
        try:
            vector = _validate_vector(raw)
        except Exception:
            self._ended = True
            raise
        value = dot(self._hidden, vector)
        self._issued.append((vector, value))
        return value

    def judge(self, answer: bytes) -> tuple[bool, dict[str, int | bool]]:
        recovered = decode_signed(answer)
        in_range = all(ENTRY_MIN <= value <= ENTRY_MAX for value in recovered)
        exact = recovered == self._hidden
        consistent = all(dot(recovered, vector) == value for vector, value in self._issued)
        return in_range and exact and consistent, {
            "dimension": DIMENSION,
            "requests": len(self._issued),
            "request_limit": QUERY_LIMIT,
            "coordinates_in_range": in_range,
            "exact_vector": exact,
            "consistent_with_issued_keys": consistent,
        }


class FixtureOracle(Oracle):
    """Compatibility wrapper for the shared browser/Python fixture."""

    def __init__(self, fixture: dict) -> None:
        super().__init__(fixture["hidden"])
