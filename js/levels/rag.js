// Level content for chapter "rag": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@rag": {
    mid: "<p><b>Retrieval-Augmented Generation (RAG)</b> splits answering into two jobs. A <b>retriever</b> finds the passages most relevant to a question in a document collection; a <b>generator</b> (a language model) writes the answer using only those passages, ideally with <b>citations</b>. This keeps answers <b>grounded</b> in sources, lets you update knowledge without retraining, and reduces <b>hallucination</b>. The quality chain is: how you <b>chunk</b> the documents → how well you retrieve and <b>rerank</b> → how faithfully the model uses what it was given.</p>",
    pro: "<p>Formally, RAG marginalises over retrieved documents: <code>p(y|x) ≈ Σ<sub>z∈top-k(x)</sub> p<sub>η</sub>(z|x) · p<sub>θ</sub>(y|x, z)</code> (Lewis et al., 2020); most production systems simply concatenate the top-k chunks into the prompt. Retrieval is usually dense (bi-encoder embeddings + approximate nearest-neighbour search such as HNSW), sparse (BM25), or hybrid via reciprocal rank fusion, followed by a cross-encoder reranker. Evaluate each stage separately: recall@k and MRR for retrieval, and faithfulness/attribution (is each claim entailed by a cited passage?) plus answer correctness for generation. Grounding measures faithfulness to the corpus, not truth, so corpus quality and prompt-injection via retrieved documents are real risks.</p>",
  },
  "rag-chunk": {
    mid: "Before retrieval, long documents are split into <b>chunks</b>, each embedded once into a <b>vector index</b>. Chunk size is a trade-off: small chunks give sharp matches but can <b>split</b> an answer across two chunks; large chunks keep answers whole but <b>dilute</b> the embedding with unrelated text and can exceed the encoder's <b>max input length</b> (text past it is silently ignored). <b>Overlap</b> between neighbours rescues answers that straddle a boundary. Measure with <code>recall@k = (# questions whose answer span lies inside a top-k chunk) / (# questions)</code>.",
    pro: {
      math: "Sliding window: chunk <code>i</code> covers words <code>[i·s, i·s + L)</code> with stride <code>s = L − o</code> (size <code>L</code>, overlap <code>o</code>). An answer of length <code>a ≤ L</code> is whole in some chunk iff <code>o ≥ a − 1</code> or it does not straddle a boundary; with random placement and <code>o = 0</code>, <code>P(split) ≈ (a − 1)/L</code>. Hashed embedding: <code>v(c) = Σ<sub>w∈c</sub> idf(w)·h(w)</code>, <code>h(w) ∈ {±1}<sup>d</sup></code>, normalised; score <code>cos(v(q), v(c))</code>. The matching part of <code>v(c)</code> shrinks roughly like <code>1/√|c|</code> as unrelated words pile up: dilution.",
      notes: [
        "Index size grows by about <code>L / (L − o)</code> with overlap; 10 to 20% is a common default.",
        "Prefer boundaries at sentences or paragraphs (recursive splitters) and count <b>tokens</b>, not words.",
        "<b>Parent-document</b> retrieval searches small chunks but returns their larger parent to the LLM, getting sharp matching and whole context.",
        "Tune chunk size on <i>your</i> questions: the optimum depends on answer length, document style and the embedding model.",
      ],
      code: `def chunks(words, size, overlap):
    step = size - overlap
    out = []
    for s in range(0, len(words), step):
        out.append((s, min(len(words), s + size)))
        if s + size >= len(words):
            break
    return out

book = open("book.txt").read().split()
answer = (512, 530)  # word span of a known answer
for size in [10, 20, 50, 100, 200]:
    cs = chunks(book, size, overlap=size // 5)
    whole = any(a <= answer[0] and answer[1] <= b for a, b in cs)
    print(size, len(cs), "answer whole in some chunk:", whole)`,
      read: [
        ["Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks (2020)", "https://arxiv.org/abs/2005.11401"],
        ["Feature hashing (Wikipedia)", "https://en.wikipedia.org/wiki/Feature_hashing"],
      ],
    },
  },
  "rag-ground": {
    mid: "A <b>closed-book</b> model answers from its weights (<b>parametric memory</b>) and will produce fluent, confident <b>hallucinations</b> about things it never saw. An <b>open-book</b> RAG system retrieves passages, places them in the prompt (<b>context stuffing</b>) and answers with citations, so each claim can be checked by an <b>attribution</b> test. A retrieval-score threshold lets it <b>abstain</b> (\"I don't know\") when nothing relevant is found. Grounded-ness here is <code>supported sentences / factual sentences</code>.",
    pro: {
      math: "Retrieval score: <code>s(q,d) = Σ<sub>w∈q∩d</sub> idf(w) / Σ<sub>w∈q</sub> idf(w)</code>, keep <code>{d ∈ top-k : s ≥ τ}</code>, abstain if empty. Closed-book model: trigram LM <code>p(w<sub>t</sub> | w<sub>t−2</sub>, w<sub>t−1</sub>) = c(w<sub>t−2</sub>w<sub>t−1</sub>w<sub>t</sub>) / c(w<sub>t−2</sub>w<sub>t−1</sub>)</code> with back-off. Attribution check (lexical stand-in for NLI): sentence <code>y</code> is supported by cited <code>d</code> iff <code>Σ<sub>w∈y∩d</sub> idf(w) / Σ<sub>w∈y</sub> idf(w) ≥ 0.8</code>.",
      notes: [
        "Real systems check attribution with an <b>NLI/entailment</b> model or an LLM judge, not word overlap.",
        "The threshold <code>τ</code> trades refusals of answerable questions against answering unanswerable ones; tune it on held-out questions.",
        "<b>Poisoned</b> or outdated documents produce answers that are faithful but false: grounding is not truth.",
        "Retrieved text is untrusted input: instructions hidden in documents (<b>indirect prompt injection</b>) can steer the generator.",
      ],
      code: `import math, re
notes = ["The lighthouse is painted green and white.",
         "The keeper is called Grandpa Odo."]
tok = lambda s: set(re.findall(r"[a-z]+", s.lower())) - {"the", "is", "what", "who", "and"}
df = {}
for n in notes:
    for w in tok(n): df[w] = df.get(w, 0) + 1
idf = lambda w: math.log(1 + (len(notes) + 1) / (df.get(w, 0) + 0.5))

def score(q, d):
    q, d = tok(q), tok(d)
    return sum(idf(w) for w in q & d) / sum(idf(w) for w in q)

def answer(q, tau=0.5):
    best = max(notes, key=lambda d: score(q, d))
    return f"{best} [1]" if score(q, best) >= tau else "I don't know."

print(answer("What colour is the lighthouse painted?"))
print(answer("Who is the mayor?"))`,
      read: [
        ["Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks (2020)", "https://arxiv.org/abs/2005.11401"],
        ["Hallucination (artificial intelligence), Wikipedia", "https://en.wikipedia.org/wiki/Hallucination_(artificial_intelligence)"],
        ["Textual entailment, Wikipedia", "https://en.wikipedia.org/wiki/Textual_entailment"],
      ],
    },
  },
  "rag-rerank": {
    mid: "Two-stage retrieval: a <b>bi-encoder</b> embeds query and passages separately, so passage vectors are precomputed and a query costs one encoding plus fast dot products over everything. A <b>cross-encoder</b> reads query and passage <i>together</i> with full attention, which is much more accurate but needs one transformer pass per pair, so it only <b>reranks</b> the bi-encoder's top 20 to 100. Quality is measured with <b>MRR</b>, <code>MRR = (1/|Q|) Σ<sub>q</sub> 1/rank<sub>q</sub></code>, and <b>precision@k</b>.",
    pro: {
      math: "Bi-encoder: <code>s<sub>bi</sub>(q,d) = ⟨E(q), E(d)⟩</code> with <code>E</code> = mean-pooled, L2-normalised MiniLM output (384-d). Cross-encoder: <code>s<sub>ce</sub>(q,d) = w<sup>T</sup> BERT([CLS] q [SEP] d [SEP])<sub>CLS</sub></code>, a single logit. Cost per query: <code>O(1)</code> encoder passes + <code>N</code> dot products vs <code>k</code> encoder passes for reranking. Final quality is bounded by first-stage recall: <code>P(relevant in final top-n) ≤ recall@k</code> of stage 1.",
      notes: [
        "ms-marco-MiniLM-L-6-v2 was trained on MS MARCO passage ranking; its logits are unnormalised relevance scores (a sigmoid just maps them to 0..1 for display).",
        "Batch query–passage pairs with padding; latency grows linearly with <code>k</code> and with passage length.",
        "Alternatives in between: <b>late interaction</b> (ColBERT) keeps per-token vectors and scores with MaxSim.",
        "Easy test sets hide the benefit: rerankers shine when many passages share the topic but only one answers.",
      ],
      code: `from sentence_transformers import SentenceTransformer, CrossEncoder, util
passages = ["In the wild, elephants usually live for 60 to 70 years.",
            "Elephants live in family herds led by the oldest female.",
            "African elephants live on grassy plains and in forests."]
bi = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
ce = CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2")
q = "Where do elephants live?"
P = bi.encode(passages, normalize_embeddings=True)
hits = util.semantic_search(bi.encode(q, normalize_embeddings=True), P, top_k=3)[0]
print("stage 1:", [h["corpus_id"] for h in hits])
scores = ce.predict([(q, passages[h["corpus_id"]]) for h in hits])
order = [hits[i]["corpus_id"] for i in scores.argsort()[::-1]]
print("reranked:", order)`,
      read: [
        ["Passage Re-ranking with BERT (2019)", "https://arxiv.org/abs/1901.04085"],
        ["Sentence-BERT (2019)", "https://arxiv.org/abs/1908.10084"],
        ["sentence-transformers: Retrieve & Re-Rank", "https://www.sbert.net/examples/applications/retrieve_rerank/README.html"],
        ["Mean reciprocal rank (Wikipedia)", "https://en.wikipedia.org/wiki/Mean_reciprocal_rank"],
      ],
    },
  },
});
