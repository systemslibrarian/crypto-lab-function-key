def recover(oracle) -> bytes:
    public = oracle.info()
    dimension = public["n"]
    coordinates = []
    for index in range(dimension):
        basis = [0] * dimension
        basis[index] = 1
        coordinates.append(oracle.request(basis))
    return bytes(value & 0xFF for value in coordinates)
