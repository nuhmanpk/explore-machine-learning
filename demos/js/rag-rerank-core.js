// Second Opinion: pure two-stage retrieval logic (no DOM), so it can be tested with node.
//   PASSAGES                   -> 60 short passages; many are look-alikes that share words but don't answer
//   TESTS                      -> 10 exam queries with the indices of the passages that really answer them
//   cosineTopK(q, vecs, k)     -> stage 1: bi-encoder ranking (dot product of unit vectors)
//   rerank(ids, scores)        -> stage 2: re-sort the stage-1 ids by cross-encoder score
//   moves(before, after)       -> [{id, from, to}] rank changes for the arrows
//   rr(ranking, rel) / mrr     -> reciprocal rank of the first relevant passage, and its mean
//   precisionAt(ranking, rel, k)
//   sigmoid(x)                 -> cross-encoder logit -> 0..1 "how well does it answer"
//   flipDeltas(prevTops, nextTops) -> how far each row must slide (for the FLIP animation)
(function (root) {
  const PASSAGES = [
    // elephants
    "In the wild, elephants usually live for 60 to 70 years.",
    "Elephants live in family herds led by the oldest female, called the matriarch.",
    "African elephants live on grassy plains and in forests south of the Sahara.",
    "An elephant's trunk has about 40,000 muscles and can lift a heavy log.",
    // honey
    "Honey never goes bad: jars found in ancient Egyptian tombs were still safe to eat.",
    "Bees make honey from flower nectar and store it in wax cells.",
    "A single bee makes only about a twelfth of a teaspoon of honey in its whole life.",
    "Honey is sweeter than sugar and was used as medicine long ago.",
    // moon
    "The Moon is about 384,000 kilometres away from Earth.",
    "The Moon has no air, so there is no weather and the sky is always black.",
    "Astronauts first walked on the Moon in 1969.",
    "The Moon looks like it changes shape because we see different parts lit by the Sun.",
    // sleep
    "Children aged 6 to 12 need about 9 to 12 hours of sleep every night.",
    "While you sleep, your brain sorts and stores what you learned during the day.",
    "Dreams mostly happen during REM sleep, when your eyes dart around.",
    "Cats sleep for up to 16 hours a day.",
    // volcanoes
    "Volcanoes erupt when melted rock called magma rises and pressure builds up under the ground.",
    "The biggest volcano in the solar system is Olympus Mons on Mars.",
    "Hawaii's islands were made by volcanoes erupting under the sea.",
    "Volcanic ash makes soil very rich, so farmers often grow crops near volcanoes.",
    // rainbow
    "A rainbow appears when sunlight shines through raindrops, which bend the light and split it into colours.",
    "Rainbows have seven colours: red, orange, yellow, green, blue, indigo and violet.",
    "A double rainbow has its second, fainter bow with the colours in reverse order.",
    "Rainbows are a favourite subject for painters and poets.",
    // octopus
    "An octopus has three hearts and blue blood.",
    "Octopuses can change colour in a split second to hide from predators.",
    "An octopus can squeeze through any gap bigger than its beak.",
    "Octopuses live in every ocean, from warm reefs to the icy deep sea.",
    // pyramids
    "The Great Pyramid of Giza was built about 4,500 years ago for the pharaoh Khufu.",
    "Pyramids were built as tombs, filled with treasures for the pharaoh's next life.",
    "The Great Pyramid was the tallest building in the world for almost 4,000 years.",
    "Thousands of workers moved huge stone blocks using ramps, sledges and water.",
    // penguins
    "Penguins cannot fly; their wings work like flippers for swimming.",
    "Emperor penguins huddle together in winter to keep warm.",
    "Most penguins live in the Southern Hemisphere, especially around Antarctica.",
    "Penguin dads balance the egg on their feet to keep it warm.",
    // teeth
    "Children have 20 baby teeth, and adults have 32 grown-up teeth.",
    "Brushing twice a day stops sugar-loving germs from making holes in your teeth.",
    "Sharks can grow and lose thousands of teeth in a lifetime.",
    "Tooth enamel is the hardest substance in the human body.",
    // extra look-alikes and other facts
    "The oldest known elephant in a zoo lived to be 86.",
    "Dogs usually live 10 to 13 years, depending on their size.",
    "Sloths sleep about 15 hours a day, hanging upside down.",
    "The Sun is about 150 million kilometres away from Earth.",
    "Mars has two small moons called Phobos and Deimos.",
    "Earthquakes happen when huge plates of rock slide past each other.",
    "Rain forms when tiny water droplets in clouds join together and get heavy.",
    "Squids and cuttlefish are cousins of the octopus.",
    "Mummies were wrapped in long strips of linen cloth.",
    "Polar bears live in the Arctic, at the opposite end of the Earth from penguins.",
    "Seals and penguins both catch fish in cold water.",
    "Bananas are berries, but strawberries are not.",
    "Chocolate comes from the seeds of the cacao tree.",
    "A blue whale's heart is as big as a small car.",
    "The Eiffel Tower grows a little taller in summer because metal expands in the heat.",
    "Lightning is five times hotter than the surface of the Sun.",
    "Owls can turn their heads almost all the way round.",
    "Giraffes only need about two hours of sleep a day.",
    "Sugar gives you quick energy, but too much is bad for your teeth.",
    "The Sahara is the largest hot desert in the world.",
  ];

  // q: an exam query. rel: indices of passages that actually answer it.
  const TESTS = [
    { q: "Where do elephants live?", rel: [2] },
    { q: "What do bees make honey from?", rel: [5] },
    { q: "Is there any weather on the Moon?", rel: [9] },
    { q: "What does my brain do while I sleep?", rel: [13] },
    { q: "Where is the biggest volcano?", rel: [17] },
    { q: "How many colours are in a rainbow?", rel: [21] },
    { q: "How does an octopus hide?", rel: [25] },
    { q: "How old is the Great Pyramid?", rel: [28] },
    { q: "How do penguin dads keep the egg warm?", rel: [35] },
    { q: "How many teeth do children have?", rel: [36] },
  ];

  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

  function cosineTopK(q, vecs, k = 20) {
    const scored = vecs.map((v, i) => ({ id: i, score: dot(q, v) }));
    scored.sort((a, b) => b.score - a.score || a.id - b.id);
    return scored.slice(0, k);
  }

  // ids in stage-1 order + one cross-encoder score each -> new order (stable on ties)
  function rerank(ids, scores) {
    return ids.map((id, i) => ({ id, score: scores[i], was: i }))
      .sort((a, b) => b.score - a.score || a.was - b.was);
  }

  function moves(before, after) {
    const pos = new Map(before.map((id, i) => [id, i]));
    return after.map((id, to) => ({ id, from: pos.has(id) ? pos.get(id) : -1, to }));
  }

  function rr(ranking, rel) {
    const R = new Set(rel);
    const i = ranking.findIndex((id) => R.has(id));
    return i < 0 ? 0 : 1 / (i + 1);
  }
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const mrr = (rankings, rels) => mean(rankings.map((r, i) => rr(r, rels[i])));
  function precisionAt(ranking, rel, k = 3) {
    const R = new Set(rel);
    return ranking.slice(0, k).filter((id) => R.has(id)).length / k;
  }
  // share of queries whose relevant passage is anywhere in the top k (recall@k, one relevant per query)
  function hitAt(ranking, rel, k) { const R = new Set(rel); return ranking.slice(0, k).some((id) => R.has(id)) ? 1 : 0; }

  const sigmoid = (x) => 1 / (1 + Math.exp(-x));

  function flipDeltas(prevTops, nextTops) {
    const out = {};
    for (const id of Object.keys(nextTops)) if (id in prevTops) out[id] = prevTops[id] - nextTops[id];
    return out;
  }

  const core = { PASSAGES, TESTS, dot, cosineTopK, rerank, moves, rr, mrr, mean, precisionAt, hitAt, sigmoid, flipDeltas };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.RerankCore = core;
})(typeof window !== "undefined" ? window : globalThis);
