from __future__ import annotations

import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class KitTests(unittest.TestCase):
    def test_solution_cli_wins_fresh_games(self):
        result = subprocess.run(
            [
                sys.executable,
                str(ROOT / "run_game.py"),
                str(ROOT / "solutions" / "basis_recovery.py"),
                "--trials",
                "10",
            ],
            check=True,
            capture_output=True,
            text=True,
            cwd=ROOT,
        )
        self.assertIn("successes=10/10", result.stdout)

    def test_starter_is_a_negative_control(self):
        result = subprocess.run(
            [
                sys.executable,
                str(ROOT / "run_game.py"),
                str(ROOT / "starters" / "recover.py"),
                "--trials",
                "20",
            ],
            check=True,
            capture_output=True,
            text=True,
            cwd=ROOT,
        )
        successes = int(result.stdout.split("successes=")[1].split("/")[0])
        self.assertLessEqual(successes, 1)


if __name__ == "__main__":
    unittest.main()
