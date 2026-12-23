# Function Key: recover the encrypted vector (Python kit)

This kit lets you play the Function Key Challenge on your own computer, with
Python 3.10 or newer and nothing else to install.

## Start here

```sh
python3 run_game.py starters/recover.py --trials 10
```

Open `starters/recover.py`, fill in the part marked `# TODO`, and run it again.
`solutions/basis_recovery.py` is a worked solution; try your own idea first.

## The game

The lab encrypts a vector x with four whole-number coordinates, each from
-9 through 9. A functional key for a vector y lets its holder learn one number
from the ciphertext and nothing else: the inner product

    x[0]*y[0] + x[1]*y[1] + x[2]*y[2] + x[3]*y[3]

Write `recover(oracle) -> bytes`. Your program gets an `oracle` with two methods:

- `oracle.info()` returns the public settings:
  `{"n": 4, "coordinate_min": -9, "coordinate_max": 9, "query_limit": 4, "result_encoding": ...}`.
  Call it with no argument, at most once per game.
- `oracle.request(y)` takes a list of four whole numbers, each from -9 through 9,
  and returns the inner product of x and y as an int. At most 4 calls per game.
  A repeated y still uses one of the 4 calls.

Return exactly four bytes, one per coordinate, in order. A coordinate c becomes the
byte `c & 0xFF`: 0 to 9 stay the same, and -1 to -9 become 255 to 247. For example
`bytes(c & 0xFF for c in [-3, 0, 9, -9])` is `bytes([253, 0, 9, 247])`.

## How a game is won

Every game draws a fresh vector x with Python's `secrets` module. You win the game
when your four bytes are exactly x; the checker also confirms that they agree with
every answer that `request(y)` gave. A guess with no request wins with probability
19^-4, about 1 in 130,000.

These end the game as an error, which is never a win or a loss, and stop the batch:
an invalid y, a fifth `request`, a second `info()` call, an argument to `info()`, a
result that is not bytes or not exactly four bytes, an exception, and a game that
takes longer than 4 seconds. Catching the error in your program does not help: the
first broken rule ends the game.

## What is in the kit

- `run_game.py` plays fresh games and counts your wins. As on the page, your program
  runs in a separate Python process and gets only `info` and `request`; the encrypted
  vector stays in the game's process. `--trials N` sets the number of games (default
  10). For 20 games or fewer it prints each game's result.
- `oracle.py` is the game: the same rules, limits and checks as the page, in the same order.
  The page answers each request with the lab's real inner-product functional
  encryption (ABDP15 over ristretto255) and its bounded discrete logarithm; this
  classroom model computes the same inner product directly, so the answers are the same.
- `starters/recover.py` is the starter, the same as on the page.
- `solutions/basis_recovery.py` is the worked solution.
- `fixtures/recovery.json` holds fixed values that both the page's tests and the
  kit's tests reproduce.
- `tests/` holds the kit's own tests: `python3 -m unittest discover -s tests`.
