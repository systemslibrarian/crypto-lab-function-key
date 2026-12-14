# Function Key vector-recovery kit

Implement `recover(oracle) -> bytes`. Call `oracle.info()` once, request at
most four coefficient vectors, and return the four recovered signed
coordinates as one-byte two's-complement values in coordinate order.

The browser challenge answers each request through the lab's ABDP15
inner-product functional-encryption implementation over ristretto255. This
downloadable standard-library model mirrors its interface, budgets,
validation, exact integer results, and checker; it is not a production FE
implementation.

Run the starter, worked solution, and independent tests from this directory:

```sh
python3 run_game.py starters/recover.py --trials 10
python3 run_game.py solutions/basis_recovery.py --trials 10
python3 -m unittest discover -s tests
```
