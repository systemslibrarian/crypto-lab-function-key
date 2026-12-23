def recover(oracle) -> bytes:
    public = oracle.info()
    n = public["n"]
    coordinates = []
    for index in range(n):
        # basis has a 1 in one place and 0 everywhere else, so the answer
        # x[0]*basis[0] + ... + x[n-1]*basis[n-1] is exactly x[index].
        basis = [0] * n
        basis[index] = 1
        coordinates.append(oracle.request(basis))
    # n such answers fix all n coordinates. One byte per coordinate:
    # c & 0xFF turns -3 into 253 (two's complement).
    return bytes(value & 0xFF for value in coordinates)
