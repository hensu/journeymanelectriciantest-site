// Deterministic, string-seeded random numbers (xmur3 hash + mulberry32).
// Stands in for Python's random.Random(seed): same seed -> same sequence, but the
// sequence itself is not Python's.

function xmur3(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

export class RNG {
  constructor(seed) {
    if (seed === undefined || seed === null) seed = `${Date.now()}-${Math.random()}`;
    this.state = xmur3(String(seed))();
  }
  random() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  randrange(n) { return Math.floor(this.random() * n); }
  randint(a, b) { return a + this.randrange(b - a + 1); }
  choice(seq) { return seq[this.randrange(seq.length)]; }
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.randrange(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  sample(seq, k) { return this.shuffle([...seq]).slice(0, k); }
}
