// CPython random.Random for a non-negative integer seed. The offline renderer
// uses Random(51) for the atlas scatter, warehouse sizes, and dispersal samples.
const N = 624;
const M = 397;
const MATRIX_A = 0x9908b0df;
const UPPER = 0x80000000;
const LOWER = 0x7fffffff;

export function pythonRandom(seed: number) {
  const mt = new Uint32Array(N);
  let mti = N + 1;

  const initGenrand = (s: number) => {
    mt[0] = s >>> 0;
    for (let i = 1; i < N; i++) {
      const prev = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = (Math.imul(1812433253, prev) + i) >>> 0;
    }
    mti = N;
  };

  const initByArray = (key: number[]) => {
    initGenrand(19650218);
    let i = 1;
    let j = 0;
    let k = Math.max(N, key.length);
    for (; k; k--) {
      const prev = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = (((mt[i] ^ Math.imul(prev, 1664525)) >>> 0) + key[j] + j) >>> 0;
      i++;
      j++;
      if (i >= N) {
        mt[0] = mt[N - 1];
        i = 1;
      }
      if (j >= key.length) j = 0;
    }
    for (k = N - 1; k; k--) {
      const prev = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = (((mt[i] ^ Math.imul(prev, 1566083941)) >>> 0) - i) >>> 0;
      i++;
      if (i >= N) {
        mt[0] = mt[N - 1];
        i = 1;
      }
    }
    mt[0] = 0x80000000;
    mti = N;
  };

  let rest = Math.abs(seed);
  const key: number[] = [];
  while (rest > 0) {
    key.push(rest >>> 0);
    rest = Math.floor(rest / 4294967296);
  }
  if (!key.length) key.push(0);
  initByArray(key);

  const int32 = () => {
    if (mti >= N) {
      for (let kk = 0; kk < N - M; kk++) {
        const y = (mt[kk] & UPPER) | (mt[kk + 1] & LOWER);
        mt[kk] = mt[kk + M] ^ (y >>> 1) ^ (y & 1 ? MATRIX_A : 0);
      }
      for (let kk = N - M; kk < N - 1; kk++) {
        const y = (mt[kk] & UPPER) | (mt[kk + 1] & LOWER);
        mt[kk] = mt[kk + (M - N)] ^ (y >>> 1) ^ (y & 1 ? MATRIX_A : 0);
      }
      const y = (mt[N - 1] & UPPER) | (mt[0] & LOWER);
      mt[N - 1] = mt[M - 1] ^ (y >>> 1) ^ (y & 1 ? MATRIX_A : 0);
      mti = 0;
    }
    let y = mt[mti++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  };

  const random = () => {
    const hi = int32() >>> 5;
    const lo = int32() >>> 6;
    return (hi * 67108864 + lo) / 9007199254740992;
  };

  const getrandbits = (k: number) => {
    if (k <= 0) return 0;
    if (k <= 32) return int32() >>> (32 - k);
    let value = 0;
    let left = k;
    let shift = 0;
    while (left > 0) {
      const take = Math.min(32, left);
      value += (int32() >>> (32 - take)) * 2 ** shift;
      shift += take;
      left -= take;
    }
    return value;
  };

  const randbelow = (n: number) => {
    const k = Math.floor(Math.log2(n)) + 1;
    let r = getrandbits(k);
    while (r >= n) r = getrandbits(k);
    return r;
  };

  return {
    random,
    uniform: (lo: number, hi: number) => lo + (hi - lo) * random(),
    randint: (lo: number, hi: number) => lo + randbelow(hi - lo + 1),
  };
}
