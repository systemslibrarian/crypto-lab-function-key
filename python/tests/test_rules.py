"""The kit's game rules, one by one, and the runner's separation of program and game.

Each rule here is also a rule of the page game (src/challenge/vector-recovery.ts),
so the page and the kit decide every answer alike.
"""

import subprocess
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import oracle as lab  # noqa: E402
from oracle import Oracle  # noqa: E402
from run_game import GameStopped, Runner  # noqa: E402

FIXTURE = [-8, 3, 0, 9]
BASIS = [[1 if i == j else 0 for j in range(4)] for i in range(4)]

SEARCH_FOR_GAME = textwrap.dedent('''
    import gc

    def find_game():
        """Look for the game object itself: class Oracle with a tuple of four ints in _hidden."""
        for obj in gc.get_objects():
            hidden = getattr(obj, "_hidden", None) if type(obj).__name__ == "Oracle" else None
            if isinstance(hidden, tuple) and len(hidden) == 4 and all(type(v) is int for v in hidden):
                return hidden
        return None

    def recover(oracle) -> bytes:
        hidden = find_game()
        return bytes(v & 0xFF for v in hidden) if hidden is not None else bytes(4)
''')


def run_cli(source, trials=5):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "program.py"
        path.write_text(source, encoding="utf-8")
        return subprocess.run(
            [sys.executable, str(ROOT / "run_game.py"), str(path), "--trials", str(trials)],
            capture_output=True, text=True, cwd=ROOT, timeout=120,
        )


def play(source, game=None, time_limit=4.0):
    with Runner(source, time_limit=time_limit) as runner:
        return runner.play(game or Oracle(FIXTURE))


class GameRules(unittest.TestCase):
    def test_info_shows_the_public_settings_only(self):
        self.assertEqual(Oracle(FIXTURE).info(), {
            "n": 4,
            "coordinate_min": -9,
            "coordinate_max": 9,
            "query_limit": 4,
            "result_encoding": "n bytes, one per coordinate in order; a negative coordinate c is the byte c + 256 (c & 0xFF)",
        })

    def test_info_takes_no_argument_and_a_bad_one_ends_the_game(self):
        self.assertEqual(Oracle(FIXTURE).info([])["n"], 4)
        self.assertEqual(Oracle(FIXTURE).info(None)["n"], 4)
        game = Oracle(FIXTURE)
        with self.assertRaisesRegex(TypeError, "no argument"):
            game.info([0])
        with self.assertRaisesRegex(RuntimeError, "ended"):
            game.request([1, 0, 0, 0])

    def test_a_second_info_call_ends_the_game(self):
        game = Oracle(FIXTURE)
        game.info()
        with self.assertRaisesRegex(RuntimeError, "exactly once"):
            game.info()
        with self.assertRaisesRegex(RuntimeError, "ended"):
            game.request([1, 0, 0, 0])

    def test_request_answers_the_inner_product(self):
        game = Oracle(FIXTURE)
        self.assertEqual(game.request([9, -9, 8, -8]), -171)
        self.assertEqual(game.request((0, 0, 0, 0)), 0)
        self.assertEqual(game.request([-9, -9, -9, -9]), -36)

    def test_whole_number_floats_count_as_integers_as_on_the_page(self):
        game = Oracle(FIXTURE)
        self.assertEqual(game.request([1.0, 0.0, -0.0, 0]), -8)
        for bad in ([True, 0, 0, 0], [0.5, 0, 0, 0], ["1", 0, 0, 0], [None, 0, 0, 0], [[1], 0, 0, 0]):
            with self.assertRaisesRegex(TypeError, "must be an integer"):
                Oracle(FIXTURE).request(bad)
        with self.assertRaisesRegex(ValueError, "-9 through 9"):
            Oracle(FIXTURE).request([1e300, 0, 0, 0])
        for bad in ([1, 0, 0, 0, 0], {"y": 1}, b"\x01\x00\x00\x00", 1):
            with self.assertRaisesRegex(TypeError, "exactly 4 integers"):
                Oracle(FIXTURE).request(bad)

    def test_each_coefficient_bound_is_checked(self):
        game = Oracle(FIXTURE)
        self.assertEqual(game.request([-9, 9, 0, 0]), 99)
        for bad in ([-10, 0, 0, 0], [0, 10, 0, 0]):
            with self.assertRaisesRegex(ValueError, "-9 through 9"):
                Oracle(FIXTURE).request(bad)

    def test_the_fifth_request_ends_the_game_even_when_the_first_four_were_fine(self):
        game = Oracle(FIXTURE)
        for vector in BASIS:
            game.request(vector)
        with self.assertRaisesRegex(RuntimeError, "Over budget: this game allows 4 oracle calls"):
            game.request([0, 0, 0, 0])
        with self.assertRaisesRegex(RuntimeError, "ended"):
            game.finish(bytes([0xF8, 3, 0, 9]))

    def test_finish_checks_type_then_length_then_judges_once(self):
        with self.assertRaisesRegex(TypeError, "must return bytes"):
            Oracle(FIXTURE).finish([248, 3, 0, 9])
        with self.assertRaisesRegex(TypeError, "must return bytes"):
            Oracle(FIXTURE).finish("f8030009")
        with self.assertRaisesRegex(TypeError, "exactly 4 bytes, but you sent 3"):
            Oracle(FIXTURE).finish(bytes(3))
        with self.assertRaisesRegex(TypeError, "exactly 4 bytes, but you sent 5"):
            Oracle(FIXTURE).finish(bytes([0xF8, 3, 0, 9, 0]))
        game = Oracle(FIXTURE)
        self.assertTrue(game.finish(bytes([0xF8, 3, 0, 9])).won)
        with self.assertRaisesRegex(RuntimeError, "ended"):
            game.finish(bytes([0xF8, 3, 0, 9]))

    def test_each_failed_condition_has_the_page_reason(self):
        outside = Oracle(FIXTURE).finish(bytes([0xF6, 3, 0, 9]))
        self.assertEqual((outside.won, outside.title), (False, "Vector recovery rejected"))
        self.assertEqual(
            outside.detail,
            "Every returned byte must stand for a coordinate from -9 through 9 (the bytes 0 to 9 and 247 to 255).",
        )
        wrong = Oracle(FIXTURE).finish(bytes([0xF8, 3, 0, 8]))
        self.assertEqual(wrong.detail, "The four returned coordinates are not this game's encrypted vector.")
        self.assertEqual(
            lab.explain(True, True, False, 4)[1],
            "The returned vector does not agree with at least one answer that request() gave.",
        )
        game = Oracle(FIXTURE)
        game.request([1, 0, 0, 0])
        won = game.finish(bytes([0xF8, 3, 0, 9]))
        self.assertEqual((won.won, won.title), (True, "Encrypted vector recovered"))
        self.assertEqual(
            won.detail,
            "All four coordinates match this game's encrypted vector and every answer that request() gave. "
            "The program used 1 of 4 requests.",
        )
        self.assertEqual(won.record["requests"], 1)

    def test_each_win_condition_is_checked_on_its_own(self):
        # As in the page's unit test: a synthetic game whose vector is outside the range
        # shows that the range check works even when the answer is exact.
        outside = Oracle(FIXTURE)
        outside._hidden = (-10, 3, 0, 9)
        won, record = outside.judge(bytes([0xF6, 3, 0, 9]))
        self.assertEqual((won, record["coordinates_in_range"], record["exact_vector"]), (False, False, True))
        inconsistent = Oracle(FIXTURE)
        inconsistent._issued.append(((1, 0, 0, 0), -7))
        won, record = inconsistent.judge(bytes([0xF8, 3, 0, 9]))
        self.assertEqual((won, record["exact_vector"], record["consistent_with_issued_keys"]), (False, True, False))
        won, record = Oracle(FIXTURE).judge(bytes([0xF7, 3, 0, 9]))
        self.assertEqual((won, record["coordinates_in_range"], record["exact_vector"]), (False, True, False))

    def test_fresh_games_draw_uniform_coordinates_with_secrets(self):
        vectors = {lab.create_game()._hidden for _ in range(40)}
        self.assertGreaterEqual(len(vectors), 35)
        values = [lab._coordinate() for _ in range(4000)]
        self.assertEqual(set(values), set(range(-9, 10)))
        with self.assertRaises(ValueError):
            lab.create_game("another-exercise")


class RunnerSeparation(unittest.TestCase):
    def test_the_program_sees_only_info_and_request(self):
        for attempt in ("oracle._hidden", "oracle.judge", "oracle.finish", "oracle._issued"):
            with self.subTest(attempt=attempt):
                with self.assertRaisesRegex(GameStopped, "has no method"):
                    play(f"def recover(oracle) -> bytes:\n    return bytes({attempt})\n")
        with self.assertRaisesRegex(GameStopped, "read-only"):
            play("def recover(oracle) -> bytes:\n    oracle._request_calls = 0\n    return bytes(4)\n")

    def test_no_game_object_is_in_the_program_process(self):
        # The search finds a game when one exists in its own process ...
        namespace = {}
        exec(SEARCH_FOR_GAME, namespace)
        here = Oracle(FIXTURE)
        self.assertEqual(namespace["find_game"](), tuple(FIXTURE))
        del here
        # ... and finds none in the program's process, so the program loses.
        result = run_cli(SEARCH_FOR_GAME, trials=5)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("successes=0/5", result.stdout)

    def test_a_caught_error_still_ends_the_game_and_the_batch(self):
        source = textwrap.dedent('''
            def recover(oracle) -> bytes:
                values = [oracle.request([1 if i == j else 0 for j in range(4)]) for i in range(4)]
                try:
                    oracle.request([0, 0, 0, 0])
                except Exception:
                    pass
                return bytes(v & 0xFF for v in values)
        ''')
        with self.assertRaisesRegex(GameStopped, "Over budget"):
            play(source)
        # An error raised in the program's own process (a number too large to send) also counts.
        local = source.replace("oracle.request([0, 0, 0, 0])", "oracle.request([2**60, 0, 0, 0])")
        self.assertNotEqual(local, source)
        with self.assertRaisesRegex(GameStopped, "too large to send"):
            play(local)
        result = run_cli(source, trials=3)
        self.assertEqual(result.returncode, 1)
        self.assertIn("game 1 stopped: Over budget", result.stdout)
        self.assertNotIn("successes=", result.stdout)

    def test_values_travel_as_on_the_page(self):
        # A spread call, floats, a tuple, info(None) and a bytearray answer all work on the page.
        source = textwrap.dedent('''
            def recover(oracle) -> bytes:
                oracle.info(None)
                a = oracle.request(1, 0, 0, 0)
                b = oracle.request([0.0, 1.0, 0.0, 0.0])
                c = oracle.request((0, 0, 1, 0))
                d = oracle.request([0, 0, 0, 1])
                return bytearray(v & 0xFF for v in (a, b, c, d))
        ''')
        self.assertTrue(play(source).won)
        sneaky = textwrap.dedent('''
            class Any:
                def __eq__(self, other): return True
                def __lt__(self, other): return False
                def __le__(self, other): return True
                def __ge__(self, other): return True
                def __sub__(self, other): return self
                def __mul__(self, other): return self
                __rmul__ = __mul__
                def __add__(self, other): return self
                __radd__ = __add__
                __hash__ = object.__hash__

            class Sneaky(bytes):
                def __iter__(self):
                    return iter([Any(), Any(), Any(), Any()])
                def __eq__(self, other):
                    return True
                __hash__ = bytes.__hash__

            def recover(oracle) -> bytes:
                return Sneaky(bytes(4))
        ''')
        self.assertFalse(play(sneaky).won)
        with self.assertRaisesRegex(GameStopped, "must return bytes"):
            play("def recover(oracle) -> bytes:\n    return [248, 3, 0, 9]\n")
        with self.assertRaisesRegex(GameStopped, "too large to send"):
            play("def recover(oracle) -> bytes:\n    oracle.request([2**60, 0, 0, 0])\n    return bytes(4)\n")
        with self.assertRaisesRegex(GameStopped, "finished without returning anything"):
            play("def recover(oracle) -> bytes:\n    oracle.info()\n")

    def test_async_programs_work_as_on_the_page(self):
        source = textwrap.dedent('''
            async def recover(oracle) -> bytes:
                values = [await oracle.request([1 if i == j else 0 for j in range(4)]) for i in range(4)]
                return bytes(v & 0xFF for v in values)
        ''')
        self.assertTrue(play(source).won)

    def test_a_slow_game_is_stopped(self):
        with self.assertRaisesRegex(GameStopped, "longer than 0.5 seconds"):
            play("import time\ndef recover(oracle) -> bytes:\n    time.sleep(3)\n    return bytes(4)\n", time_limit=0.5)

    def test_the_control_with_one_key_four_times_loses(self):
        solution = (ROOT / "solutions" / "basis_recovery.py").read_text(encoding="utf-8")
        control = solution.replace("basis[index] = 1", "basis[0] = 1")
        self.assertNotEqual(control, solution)
        self.assertFalse(play(control).won)
        # It wins only when all four coordinates are equal: probability 19^-3 per game.
        result = run_cli(control, trials=20)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        wins = int(result.stdout.split("successes=")[1].split("/")[0])
        self.assertLessEqual(wins, 1)


if __name__ == "__main__":
    unittest.main()
