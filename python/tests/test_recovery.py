import importlib.util
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from oracle import (  # noqa: E402
    DIMENSION,
    ENTRY_MAX,
    ENTRY_MIN,
    QUERY_LIMIT,
    FixtureOracle,
    Oracle,
    decode_signed,
    encode_signed,
)


def load_recover(relative: str):
    path = ROOT / relative
    spec = importlib.util.spec_from_file_location(path.stem, path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.recover


class RecoveryContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = json.loads((ROOT / "fixtures" / "recovery.json").read_text())

    def test_shared_fixture_answers_and_encoding(self):
        oracle = FixtureOracle(self.fixture)
        for case in self.fixture["cases"][:QUERY_LIMIT]:
            self.assertEqual(oracle.request(case["y"]), case["value"])
        extra = FixtureOracle(self.fixture)
        self.assertEqual(
            extra.request(self.fixture["cases"][QUERY_LIMIT]["y"]),
            self.fixture["cases"][QUERY_LIMIT]["value"],
        )
        self.assertEqual(encode_signed(self.fixture["hidden"]).hex(), self.fixture["encoded"])
        self.assertEqual(decode_signed(bytes.fromhex(self.fixture["encoded"])), tuple(self.fixture["hidden"]))

    def test_worked_solution_recovers_fixture_and_fresh_vectors(self):
        recover = load_recover("solutions/basis_recovery.py")
        fixed = FixtureOracle(self.fixture)
        self.assertTrue(fixed.judge(recover(fixed))[0])
        for _ in range(10):
            oracle = Oracle()
            self.assertTrue(oracle.judge(recover(oracle))[0])

    def test_starter_is_a_losing_control(self):
        recover = load_recover("starters/recover.py")
        oracle = Oracle([-8, 3, 0, 9])
        self.assertFalse(oracle.judge(recover(oracle))[0])

    def test_contract_and_budgets_fail_closed(self):
        oracle = Oracle([-8, 3, 0, 9])
        info = oracle.info()
        self.assertEqual(
            (info["n"], info["coordinate_min"], info["coordinate_max"], info["query_limit"]),
            (DIMENSION, ENTRY_MIN, ENTRY_MAX, QUERY_LIMIT),
        )
        with self.assertRaisesRegex(RuntimeError, "exactly once"):
            oracle.info()

        over = Oracle([-8, 3, 0, 9])
        for _ in range(QUERY_LIMIT):
            self.assertEqual(over.request([1, 0, 0, 0]), -8)
        with self.assertRaisesRegex(RuntimeError, "Over budget"):
            over.request([1, 0, 0, 0])

    def test_invalid_and_duplicate_requests_are_charged(self):
        duplicate = Oracle([-8, 3, 0, 9])
        self.assertEqual(duplicate.request([1, 0, 0, 0]), -8)
        self.assertEqual(duplicate.request([1, 0, 0, 0]), -8)

        for bad, message in [([1, 0, 0], "exactly 4"), ([1, 0.5, 0, 0], "integer"), ([10, 0, 0, 0], "-9 through 9")]:
            invalid = Oracle([-8, 3, 0, 9])
            with self.assertRaisesRegex((TypeError, ValueError), message):
                invalid.request(bad)
            with self.assertRaisesRegex(RuntimeError, "ended"):
                invalid.request([1, 0, 0, 0])

    def test_exact_result_schema_range_and_consistency(self):
        with self.assertRaisesRegex(TypeError, "exactly 4 bytes"):
            Oracle().judge(b"short")
        with self.assertRaisesRegex(TypeError, "exactly 4 bytes"):
            Oracle().judge(bytearray(4))

        oracle = Oracle([-8, 3, 0, 9])
        oracle.request([1, 0, 0, 0])
        won, record = oracle.judge(bytes([0xF8, 3, 0, 9]))
        self.assertTrue(won)
        self.assertTrue(record["consistent_with_issued_keys"])
        self.assertFalse(Oracle([-8, 3, 0, 9]).judge(bytes([0xF6, 3, 0, 9]))[0])


if __name__ == "__main__":
    unittest.main()
