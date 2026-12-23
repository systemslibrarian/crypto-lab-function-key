def recover(oracle) -> bytes:
    # oracle.info() gives the settings: n = 4 coordinates, each from -9 through 9,
    # and query_limit = 4 requests. You may call it at most once.
    public = oracle.info()
    n = public["n"]

    # oracle.request(y) takes a list of n whole numbers from -9 through 9 and
    # returns one number: x[0]*y[0] + x[1]*y[1] + ... + x[n-1]*y[n-1], where x is
    # the encrypted vector (Python counts from 0, so x[0] is the first coordinate).
    # Each call uses one of your 4 requests. For example,
    #     answer = oracle.request([2, 0, -1, 0])   # the answer is 2*x[0] - x[2]

    # TODO: choose up to four vectors y and work out all n coordinates of x.
    coordinates = [0] * n

    # One byte per coordinate, in order. c & 0xFF turns -3 into the byte 253.
    return bytes(c & 0xFF for c in coordinates)
