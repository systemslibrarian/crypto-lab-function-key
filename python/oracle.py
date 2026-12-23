"""Independent standard-library model of the Function Key Challenge game.

The page is the cryptographic version: it answers each request by running the
lab's ABDP15 KeyDer and Decrypt over ristretto255.  This take-home model keeps
the same public methods, limits, checks, error order and results, so students
can work without a browser.  It is a classroom model, not an FE library.

run_game.py runs a student program in a separate Python process.  That program
gets only the public methods info and request, as on the page; the hidden
vector stays in this process.
"""

from __future__ import annotations

import math
import secrets
from collections.abc import Iterable
from dataclasses import dataclass, field

EXERCISES = ("function-key-vector-recovery",)
DIMENSION = 4
ENTRY_MIN = -9
ENTRY_MAX = 9
QUERY_LIMIT = 4
INFO_LIMIT = 1
RESULT_ENCODING = (
    "n bytes, one per coordinate in order; a negative coordinate c is the byte c + 256 (c & 0xFF)"
)


def _validate_vector(raw: object) -> tuple[int, ...]:
    """The page's check of one request: a list of four integers from -9 through 9.

    As on the page, a whole-number float such as 1.0 counts as an integer: the
    page receives numbers as JavaScript numbers and cannot tell 1.0 from 1.
    """
    if not isinstance(raw, (list, tuple)) or len(raw) != DIMENSION:
        raise TypeError(f"oracle.request(y) needs a list of exactly {DIMENSION} integers.")
    values = []
    for index, value in enumerate(raw):
        if isinstance(value, bool):
            raise TypeError(f"oracle.request(y): coordinate {index} must be an integer.")
        if isinstance(value, float) and math.isfinite(value) and value.is_integer():
            value = int(value)
        if not isinstance(value, int):
            raise TypeError(f"oracle.request(y): coordinate {index} must be an integer.")
        if not ENTRY_MIN <= value <= ENTRY_MAX:
            raise ValueError(
                f"oracle.request(y): coordinate {index} must be from "
                f"{ENTRY_MIN} through {ENTRY_MAX}."
            )
        values.append(int(value))
    return tuple(values)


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
    return sum(a * b for a, b in zip(left_values, right_values))


def _coordinate() -> int:
    """One uniform coordinate from -9 through 9, from the secrets module."""
    return secrets.randbelow(ENTRY_MAX - ENTRY_MIN + 1) + ENTRY_MIN


@dataclass
class Outcome:
    won: bool
    title: str
    detail: str
    record: dict = field(default_factory=dict)


def explain(in_range: bool, exact: bool, consistent: bool, requests_used: int) -> tuple[str, str]:
    """The page's title and reason for a finished game."""
    if in_range and exact and consistent:
        return (
            "Encrypted vector recovered",
            "All four coordinates match this game's encrypted vector and every answer that "
            f"request() gave. The program used {requests_used} of {QUERY_LIMIT} requests.",
        )
    if not in_range:
        reason = (
            f"Every returned byte must stand for a coordinate from {ENTRY_MIN} through "
            f"{ENTRY_MAX} (the bytes 0 to 9 and 247 to 255)."
        )
    elif not exact:
        reason = "The four returned coordinates are not this game's encrypted vector."
    else:
        reason = "The returned vector does not agree with at least one answer that request() gave."
    return "Vector recovery rejected", reason


class Oracle:
    """One fresh recovery game. Make a new one for every game.

    info and request are the two methods a student program may call. finish
    judges the program's answer once; run_game.py calls it, the program cannot.
    """

    def __init__(self, coordinates: Iterable[int] | None = None) -> None:
        if coordinates is None:
            hidden = tuple(_coordinate() for _ in range(DIMENSION))
        else:
            hidden = tuple(coordinates)
        if len(hidden) != DIMENSION or any(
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
            raise RuntimeError("This game has ended. Start a fresh game.")

    def info(self, argument: object = None) -> dict[str, int | str]:
        """The public settings. No argument; at most one call per game."""
        self._ensure_live()
        self._info_calls += 1
        try:
            if self._info_calls > INFO_LIMIT:
                raise RuntimeError(
                    "This game allows info() exactly once; a second call ends the game as an error."
                )
            if argument is not None and argument != []:
                raise TypeError("Call oracle.info() with no argument.")
        except Exception:
            self._ended = True
            raise
        return {
            "n": DIMENSION,
            "coordinate_min": ENTRY_MIN,
            "coordinate_max": ENTRY_MAX,
            "query_limit": QUERY_LIMIT,
            "result_encoding": RESULT_ENCODING,
        }

    def request(self, raw: object) -> int:
        """The inner product of the hidden vector with y, for one of the 4 requests."""
        self._ensure_live()
        # Charge before validation, as the page does: a malformed request uses
        # its call, and any error ends the game.
        self._request_calls += 1
        try:
            if self._request_calls > QUERY_LIMIT:
                raise RuntimeError(
                    f"Over budget: this game allows {QUERY_LIMIT} oracle calls, and your program "
                    f"made call number {self._request_calls} (oracle.request). "
                    "The game ends as an error, never a win."
                )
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

    def finish(self, answer: object) -> Outcome:
        """Judge the program's answer once, with the page's checks in the page's order."""
        self._ensure_live()
        self._ended = True
        if not isinstance(answer, bytes):
            raise TypeError(
                "recover(oracle) must return bytes: exactly four bytes, one per coordinate."
            )
        if len(answer) != DIMENSION:
            raise TypeError(
                f"Wrong length: recover(oracle) result must be exactly {DIMENSION} bytes, "
                f"but you sent {len(answer)}."
            )
        won, record = self.judge(answer)
        title, detail = explain(
            record["coordinates_in_range"], record["exact_vector"],
            record["consistent_with_issued_keys"], len(self._issued),
        )
        return Outcome(won, title, detail, record)


class FixtureOracle(Oracle):
    """The game with the shared fixture's vector (python/fixtures/recovery.json)."""

    def __init__(self, fixture: dict) -> None:
        super().__init__(fixture["hidden"])


def create_game(exercise: str = EXERCISES[0]) -> Oracle:
    if exercise not in EXERCISES:
        raise ValueError(f"unknown exercise {exercise!r}; this kit has {', '.join(EXERCISES)}")
    return Oracle()
