// Chop the Book: pure chunking + retrieval logic (no DOM), so it can be tested with node.
//   BOOK, QUESTIONS               -> the built-in Junior Ranger handbook and 12 questions with known answer spans
//   words(text)                   -> the book as a list of words (split on spaces, punctuation kept)
//   findSpan(words, phrase)       -> [start, end) word range of a phrase inside the book
//   makeChunks(n, size, overlap)  -> [{start, end}] windows of `size` words, each starting size-overlap after the last
//   wordVec(w, dim)               -> a fixed random ±1 "fingerprint" for a word (hashing trick)
//   embed(tokens, idf, dim)       -> idf-weighted sum of word fingerprints, normalised to length 1
//   buildIndex(size, overlap)     -> chunks + their vectors; only the first WINDOW words of a chunk are read
//   retrieve(index, question, k)  -> top-k chunks by cosine similarity
//   status(chunk, span)           -> "hit" (whole answer in the part Robo reads) | "buried" (in the chunk, but past
//                                    the reading window) | "split" (the chunk edge cuts the answer) | "miss"
//   evaluate(size, overlap)       -> per-question results + recall@1 and recall@3
//   sweep(sizes, overlap)         -> [{size, r1, r3}] for the curve
(function (root) {
  const R = typeof module !== "undefined" && module.exports ? require("./live-rag-core.js") : root.RagCore;

  const PARAS = [
    "Welcome to Whistlewood Forest, Junior Ranger! This handbook will help you explore the forest safely and kindly. Whistlewood got its name from the wind, which whistles through the hollow pine trunks on the north ridge. The forest covers about forty square kilometres, and it has three lakes, two rivers and one very old stone bridge. Rangers have looked after Whistlewood for more than one hundred years. Today there are twelve full-time rangers and many helpers, just like you. Your job as a Junior Ranger is to watch, listen, learn and leave everything as you found it. Keep this handbook in your backpack. When you finish every activity inside, you can earn the silver acorn badge at the ranger station.",
    "The ranger station sits at the main gate, next to the big car park. It is a wooden cabin with a green roof and a tall flagpole. Inside you will find maps, a lost-and-found box and a tank of baby trout. The station opens at eight o'clock in the morning and closes at six o'clock in the evening. If you need help, ring the brass bell by the door and a ranger will come. The head ranger is called Marta Oakley. She has worked in the forest for twenty-two years and can copy the call of almost every bird. Ask her about the night the beavers flooded the car park!",
    "Whistlewood has four marked trails, and each one has its own colour. The red trail is short and flat, perfect for little legs and wheelchairs. The blue trail follows the river to Heron Lake and takes about two hours. The yellow trail climbs to the north ridge, where the pines whistle. The black trail is the longest and hardest, and it is only open in summer. Every trail is marked with painted stripes on the trees, so look for a stripe every few minutes. If you cannot see a stripe for a long time, walk back to the last one you saw. Never take shortcuts between trails, because shortcuts squash young plants and scare animals.",
    "Many animals live in Whistlewood, but most of them are shy. Red deer graze in the meadows at dawn and dusk. Badgers dig their homes, called setts, under the old oak trees. Beavers build dams on the lower river, and their dams create ponds where frogs and dragonflies live. The rarest animal in the forest is the pine marten, a fluffy brown hunter with a creamy yellow bib. Only about thirty pine martens live here, so if you see one, tell a ranger. Remember: never feed wild animals. Human food makes them sick, and it teaches them to come too close to people.",
    "Bring binoculars, because Whistlewood is a great place for birds. Woodpeckers drum on dead trees to talk to each other. Owls hunt at night and sleep in hollow trunks during the day. In spring, more than fifty kinds of birds build nests in the forest. The most famous bird is the kingfisher, which lives along the blue trail. It is bright blue and orange and dives into the river to catch tiny fish. Herons stand very still at the edge of Heron Lake, waiting for a meal. Sit quietly for five minutes and count how many different bird songs you can hear.",
    "The oldest tree in the forest is the Grandmother Oak, which is about six hundred years old. Its trunk is so wide that five children holding hands can just reach around it. In autumn the forest floor fills with mushrooms. Some are safe, but some are very poisonous, so never pick or eat any mushroom you find. Bluebells cover the ground in late spring, turning whole valleys purple and blue. Stinging nettles grow near the rivers; if one stings you, a dock leaf may help it feel better. Moss grows on the shady side of trees and rocks, and it soaks up rain like a sponge.",
    "The weather in Whistlewood can change quickly. Mornings are often misty, especially near the lakes. Summer afternoons can bring sudden thunderstorms. If you hear thunder, leave the ridge and the lake shores at once, and wait in a low place away from tall single trees. Winter brings snow to the north ridge, and the black trail closes from October to May. Always check the weather board at the ranger station before you set off. Pack a rain jacket even when the sky is blue, because a sunny morning can turn into a soggy afternoon.",
    "A good ranger backpack holds a few important things. Pack water, a snack, a whistle, a map, a small first-aid kit and a rain jacket. The whistle is for emergencies: three short blasts mean you need help. Rangers answer with two blasts, which means we hear you and we are coming. Always tell a grown-up which trail you are taking and when you will be back. Stay with your group, and if you get lost, stay where you are, hug a tree and blow your whistle. It is much easier for rangers to find someone who stays still.",
    "Campfires are only allowed in the stone fire rings at Pinecone Camp. Never light a fire anywhere else, even a tiny one, because a dry forest can burn very fast. A grown-up must look after every fire. Keep a bucket of water next to the ring before you strike the first match. When you are finished, pour water on the fire, stir the ashes, and pour again until everything is cold to the touch. Toasting marshmallows is allowed, but please take all your wrappers and sticks home with you.",
    "Whistlewood is a dark sky park, which means there are almost no bright lights at night. On a clear night you can see thousands of stars and even the Milky Way. The best place for stargazing is the meadow behind Pinecone Camp. In August, look for shooting stars, which zoom across the sky almost every few minutes. Use a red torch instead of a white one, because red light keeps your eyes ready for the dark. Bats come out at sunset to catch moths and midges over the lakes.",
    "The Junior Ranger promise is simple: take only photos, leave only footprints. Carry all your rubbish home, including apple cores and banana skins, because they take a long time to rot and they are not good food for animals. Do not carve names into trees or move rocks from the river. Keep dogs on a lead so they do not chase the deer or dig up badger setts. If you find litter left by someone else, pick it up if it is safe and bring it to the ranger station. Every year, Junior Rangers collect more than two hundred bags of litter.",
    "To earn your silver acorn badge, finish five activities from this handbook. Spot three kinds of birds, find the Grandmother Oak, walk one whole trail, draw a map of your favourite place and learn the whistle code. Then visit the ranger station and show your handbook to a ranger. You will say the Junior Ranger promise out loud, and then you will receive your badge. Wear it with pride, and come back soon. The forest will be waiting for you.",
  ];
  const BOOK = PARAS.join(" ");

  // q: what a kid asks. a: the exact words in the book that answer it.
  const QUESTIONS = [
    { q: "How did Whistlewood Forest get its name?", a: "Whistlewood got its name from the wind, which whistles through the hollow pine trunks on the north ridge." },
    { q: "What time does the ranger station open in the morning?", a: "The station opens at eight o'clock in the morning and closes at six o'clock in the evening." },
    { q: "Which trail goes to Heron Lake?", a: "The blue trail follows the river to Heron Lake and takes about two hours." },
    { q: "What should I do if I can't see a trail stripe?", a: "If you cannot see a stripe for a long time, walk back to the last one you saw." },
    { q: "What is the rarest animal in the forest?", a: "The rarest animal in the forest is the pine marten, a fluffy brown hunter with a creamy yellow bib." },
    { q: "What colours is the kingfisher?", a: "the kingfisher, which lives along the blue trail. It is bright blue and orange" },
    { q: "How old is the Grandmother Oak?", a: "the Grandmother Oak, which is about six hundred years old." },
    { q: "What should I do if I hear thunder?", a: "If you hear thunder, leave the ridge and the lake shores at once, and wait in a low place away from tall single trees." },
    { q: "What do three blasts on a whistle mean?", a: "The whistle is for emergencies: three short blasts mean you need help." },
    { q: "How do I put out the fire when I am finished?", a: "pour water on the fire, stir the ashes, and pour again until everything is cold to the touch." },
    { q: "Where is the best place to watch the stars?", a: "The best place for stargazing is the meadow behind Pinecone Camp." },
    { q: "How many activities must I finish to earn the badge?", a: "To earn your silver acorn badge, finish five activities from this handbook." },
  ];

  const words = (text) => String(text).split(/\s+/).filter(Boolean);
  const norm = (w) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

  function findSpan(ws, phrase) {
    const p = words(phrase).map(norm);
    const W = ws.map(norm);
    outer: for (let i = 0; i + p.length <= W.length; i++) {
      for (let j = 0; j < p.length; j++) if (W[i + j] !== p[j]) continue outer;
      return [i, i + p.length];
    }
    return null;
  }

  // Windows of `size` words; the next one starts (size - overlap) words later. The last window may be shorter.
  function makeChunks(n, size, overlap = 0) {
    size = Math.max(1, Math.round(size));
    overlap = Math.max(0, Math.min(size - 1, Math.round(overlap)));
    const step = size - overlap;
    const out = [];
    for (let s = 0; s < n; s += step) {
      out.push({ start: s, end: Math.min(n, s + size) });
      if (s + size >= n) break;
    }
    return out;
  }

  // Hashing trick: every word gets the same fixed random ±1 pattern every time (FNV-1a hash + xorshift).
  const DIM = 512;
  // Like a real embedding model's input limit (MiniLM reads 256 word pieces), scaled down for a small book.
  const WINDOW = 80;
  const vecCache = new Map();
  function wordVec(w, dim = DIM) {
    const key = dim + ":" + w;
    if (vecCache.has(key)) return vecCache.get(key);
    let h = 2166136261;
    for (let i = 0; i < w.length; i++) { h ^= w.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    const v = new Float64Array(dim);
    for (let d = 0; d < dim; d++) {
      h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0;
      v[d] = h & 1 ? 1 : -1;
    }
    vecCache.set(key, v);
    return v;
  }

  function embed(tokens, idf, dim = DIM) {
    const v = new Float64Array(dim);
    for (const t of tokens) {
      const wv = wordVec(t, dim), g = idf(t);
      for (let d = 0; d < dim; d++) v[d] += g * wv[d];
    }
    let s = 0;
    for (let d = 0; d < dim; d++) s += v[d] * v[d];
    s = Math.sqrt(s) || 1;
    for (let d = 0; d < dim; d++) v[d] /= s;
    return v;
  }

  // Word rarity is measured once over the book's sentences, so it does not change when you re-chop.
  const WORDS = words(BOOK);
  const SENTENCES = BOOK.split(/(?<=[.!?])\s+/);
  const DF = new Map();
  SENTENCES.forEach((s) => new Set(R.tokenize(s)).forEach((t) => DF.set(t, (DF.get(t) || 0) + 1)));
  const idf = (t) => Math.log((SENTENCES.length + 1) / ((DF.get(t) || 0) + 1)) + 1;
  // tokens of every book word, computed once (a word can give 0 tokens, e.g. "the")
  const WORD_TOKENS = WORDS.map((w) => R.tokenize(w));
  const SPANS = QUESTIONS.map((x) => findSpan(WORDS, x.a));

  function chunkTokens(c) {
    const out = [];
    for (let i = c.start; i < c.end; i++) out.push(...WORD_TOKENS[i]);
    return out;
  }

  function buildIndex(size, overlap = 0, dim = DIM, windowWords = WINDOW) {
    const chunks = makeChunks(WORDS.length, size, overlap);
    chunks.forEach((c, i) => {
      c.id = i;
      c.read = Math.min(c.end, c.start + windowWords);
      c.vec = embed(chunkTokens({ start: c.start, end: c.read }), idf, dim);
    });
    return { size, overlap, dim, window: windowWords, chunks };
  }

  function retrieve(index, question, k = 3) {
    const q = embed(R.tokenize(question), idf, index.dim);
    const scores = index.chunks.map((c) => R.dot(q, c.vec));
    return R.topK(scores, k).map((i) => ({ chunk: index.chunks[i], score: scores[i] }));
  }

  function status(chunk, span) {
    if (!chunk || !span) return "miss";
    const read = chunk.read == null ? chunk.end : chunk.read;
    if (chunk.start <= span[0] && read >= span[1]) return "hit";
    if (chunk.start <= span[0] && chunk.end >= span[1]) return "buried";
    if (chunk.start < span[1] && chunk.end > span[0]) return "split";
    return "miss";
  }

  function evaluate(size, overlap = 0, dim = DIM, windowWords = WINDOW) {
    const index = buildIndex(size, overlap, dim, windowWords);
    const results = QUESTIONS.map((x, qi) => {
      const top = retrieve(index, x.q, 3);
      const span = SPANS[qi];
      const st = status(top[0].chunk, span);
      const at3 = top.some((t) => status(t.chunk, span) === "hit");
      const canHit = index.chunks.some((c) => status(c, span) === "hit");
      return { qi, top, span, status: st, hit1: st === "hit", hit3: at3, canHit };
    });
    const n = results.length;
    return {
      index, results,
      r1: results.filter((r) => r.hit1).length / n,
      r3: results.filter((r) => r.hit3).length / n,
      counts: Object.fromEntries(["hit", "split", "buried", "miss"].map((k) => [k, results.filter((r) => r.status === k).length])),
    };
  }

  const SWEEP_SIZES = [8, 12, 16, 20, 25, 30, 40, 50, 60, 80, 100, 130, 160, 200, 250, 300];
  function sweep(sizes = SWEEP_SIZES, overlapPct = 0, dim = DIM) {
    return sizes.map((size) => {
      const e = evaluate(size, Math.round((size * overlapPct) / 100), dim);
      return { size, r1: e.r1, r3: e.r3 };
    });
  }

  const core = { PARAS, BOOK, QUESTIONS, WORDS, SPANS, DIM, WINDOW, SWEEP_SIZES, words, findSpan, makeChunks, wordVec, embed, idf, buildIndex, retrieve, status, evaluate, sweep };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.ChunkCore = core;
})(typeof window !== "undefined" ? window : globalThis);
