// Level content for chapter "graphs": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@graphs": {
    mid: "<p>A <b>graph</b> <code>G = (V, E)</code> is a set of <b>nodes</b> joined by <b>edges</b>, which may be directed or weighted. This chapter covers the classic graph tasks: <b>community detection</b> and <b>link prediction</b> in a social network, <b>ranking</b> nodes with PageRank, <b>retrieval</b> with TF-IDF, and learning node labels with a <b>graph neural network</b>.</p>",
    pro: "<p>Most of the chapter is linear algebra on the <b>adjacency matrix</b> A and degree matrix D. PageRank is the stationary vector of a damped random walk <code>π = (1 − d)/N · 1 + d P<sup>T</sup>π</code>; label propagation and GCN layers both repeatedly apply a normalised neighbourhood average such as <code>D<sup>−1</sup>(A + I)</code>, whose powers smooth signals over the graph (the spectral view of a graph filter). TF-IDF retrieval lives in the bipartite term–document graph, with PageRank as a query-independent prior. Beyond: modularity-based community detection (Louvain, Leiden), node embeddings (DeepWalk, node2vec), attention-based GNNs (GAT), graph transformers and knowledge-graph retrieval for LLMs.</p>",
  },
  "graph-social": {
    mid: "<b>Label propagation</b> finds <b>communities</b> by letting each node, in random order, adopt the most common label among its neighbours until labels stop changing. <b>Link prediction</b> then scores unconnected pairs: <b>common neighbours</b> <code>|N(u) ∩ N(v)|</code>, or <b>Jaccard</b> <code>|N(u) ∩ N(v)| / |N(u) ∪ N(v)|</code>, which stops popular people winning just for having many friends. The idea that friends of friends become friends is <b>triadic closure</b>.",
    pro: {
      math: "<p>Asynchronous label propagation (Raghavan et al., 2007): start with <code>ℓ(v) = v</code>; repeatedly visit nodes in random order and set <code>ℓ(v) ← argmax<sub>c</sub> |{u ∈ N(v) : ℓ(u) = c}|</code>, breaking ties at random, until every node holds a label shared by a maximal number of its neighbours.</p><p>Link scores for a non-edge (u, v), with N(·) the neighbour set: <code>CN = |N(u) ∩ N(v)|</code>, <code>Jaccard = |N(u) ∩ N(v)| / |N(u) ∪ N(v)|</code>, <code>Adamic–Adar = Σ<sub>w ∈ N(u)∩N(v)</sub> 1/log deg(w)</code>. The layout is force-directed (Fruchterman–Reingold style): repulsion between all pairs, springs along edges.</p>",
      notes: [
        "Label propagation is near-linear, O(|E|) per sweep, with few sweeps in practice; it is non-deterministic, so the demo fixes the seed.",
        "It can collapse into one giant community or vary run to run; <b>Louvain</b> and <b>Leiden</b> optimise modularity and are more stable.",
        "Scoring all non-edges is O(|V|²); real systems only score friends-of-friends candidates, then rank them with a learned model using many more signals.",
        "Recommending only near-neighbours reinforces clusters (<b>filter bubbles</b>); diversity terms or exploration counter it.",
      ],
      code: `import networkx as nx
from networkx.algorithms.community import asyn_lpa_communities

G = nx.karate_club_graph()
groups = list(asyn_lpa_communities(G, seed=1))
print(len(groups), "groups:", [sorted(c) for c in groups])

u = 0
cands = [(u, v) for v in G if v != u and not G.has_edge(u, v)]
cn = sorted(((len(list(nx.common_neighbors(G, a, b))), b) for a, b in cands), reverse=True)
jac = sorted(nx.jaccard_coefficient(G, cands), key=lambda t: -t[2])
print("top by common neighbours:", [(v, s) for s, v in cn[:3]])
print("top by Jaccard:          ", [(v, round(s, 2)) for _, v, s in jac[:3]])`,
      read: [
        ["Label propagation algorithm (Wikipedia)", "https://en.wikipedia.org/wiki/Label_propagation_algorithm"],
        ["NetworkX: community algorithms", "https://networkx.org/documentation/stable/reference/algorithms/community.html"],
        ["NetworkX: link prediction", "https://networkx.org/documentation/stable/reference/algorithms/link_prediction.html"],
      ],
    },
  },
  "graph-pagerank": {
    mid: "<b>PageRank</b> is the long-run share of time a <b>random surfer</b> spends on each page: with probability d (the <b>damping factor</b>, typically 0.85) she follows a random out-link, otherwise she <b>teleports</b> to a random page. It is the <b>stationary distribution</b> of that <b>Markov chain</b>, computed by <b>power iteration</b>: <code>PR(j) = (1 − d)/N + d · Σ<sub>i→j</sub> PR(i)/outdeg(i)</code>, repeated until it stops changing.",
    pro: {
      math: "<p>Let <code>M<sub>ji</sub> = 1/outdeg(i)</code> if i → j, with <b>dangling</b> columns (no out-links) set to 1/N. The Google matrix <code>𝔾 = dM + (1 − d)/N · 11<sup>T</sup></code> is column-stochastic, positive and hence irreducible and aperiodic, so by Perron–Frobenius it has a unique stationary vector <code>π = 𝔾π</code>, <code>Σπ<sub>j</sub> = 1</code>.</p><p>Power iteration <code>π<sup>(t+1)</sup> = 𝔾π<sup>(t)</sup></code> converges geometrically: <code>‖π<sup>(t)</sup> − π‖<sub>1</sub> = O(d<sup>t</sup>)</code>, since the second eigenvalue of 𝔾 has modulus ≤ d. The surfer simulation is a Monte Carlo estimate whose visit frequencies converge to π by the ergodic theorem, with error ~ <code>1/√steps</code>.</p>",
      notes: [
        "Each iteration is O(|E|) with a sparse matrix; about 50 iterations reach 10<sup>−4</sup> precision at d = 0.85, which is what made it web-scale.",
        "Smaller d converges faster and flattens the ranking; d → 1 makes the result sensitive to traps and slow to converge.",
        "Plain PageRank is easy to game with <b>link farms</b>; TrustRank-style personalised teleport vectors and spam detection counter it.",
        "<b>Personalised PageRank</b> (teleport to chosen seed nodes) powers recommendations and is used inside some GNNs (APPNP).",
      ],
      code: `import numpy as np, networkx as nx

G = nx.DiGraph([(0, 1), (1, 2), (2, 0), (3, 2), (4, 2), (4, 3), (5, 4), (5, 6)])  # 6 is dangling
N, d = G.number_of_nodes(), 0.85
M = np.zeros((N, N))
for i in G:
    out = list(G.successors(i))
    for j in out or range(N):                 # dangling node spreads evenly
        M[j, i] = 1 / (len(out) or N)
pr = np.full(N, 1 / N)
for it in range(1, 200):
    new = (1 - d) / N + d * M @ pr
    done = np.abs(new - pr).sum() < 1e-10
    pr = new
    if done:
        break
print("power iteration:", np.round(pr, 4), f"({it} iterations)")
print("networkx:       ", np.round([nx.pagerank(G, alpha=d)[i] for i in range(N)], 4))`,
      read: [
        ["PageRank (Wikipedia)", "https://en.wikipedia.org/wiki/PageRank"],
        ["NetworkX: pagerank", "https://networkx.org/documentation/stable/reference/algorithms/generated/networkx.algorithms.link_analysis.pagerank_alg.pagerank.html"],
      ],
    },
  },
  "graph-search": {
    mid: "This is the <b>vector space model</b> of retrieval: each page and the query become <b>TF-IDF</b> vectors and pages are ranked by <b>cosine similarity</b>. <b>Term frequency</b> is sublinear, <code>tf = 1 + ln(count)</code>, and <b>inverse document frequency</b> <code>idf = ln((N + 1)/(df + 1)) + 1</code> makes rare words count more. The demo then mixes in PageRank as a popularity signal: <code>score = (1 − m)·cosine + m·popularity</code>.",
    pro: {
      math: "<p>For term w in document d: <code>tf(w, d) = 1 + ln c(w, d)</code> if the count c &gt; 0, else 0; <code>idf(w) = ln((N + 1)/(df(w) + 1)) + 1</code>, with N documents and df(w) the number containing w. Weights <code>x<sub>d,w</sub> = tf · idf</code>, then each vector is L2-normalised.</p><p>Because both vectors have unit length, <code>cos(q, d) = Σ<sub>w</sub> q<sub>w</sub> d<sub>w</sub></code>: a sum of per-word contributions (the chips in the demo), which makes the ranking easy to explain. Final score <code>s(d) = (1 − m) cos(q, d) + m · PR̃(d)</code>, with PR̃ the PageRank scaled to [0, 1] over the hidden 'see also' links; only pages sharing at least one query term are ranked.</p>",
      notes: [
        "An <b>inverted index</b> (term → list of documents) makes query cost proportional to the postings of the query terms, not to N.",
        "Stop-word removal and stemming help recall but make mistakes (merging unrelated words); real engines use Porter stemming or lemmatisation.",
        "<b>BM25</b> refines TF-IDF with term-frequency saturation and document-length normalisation and is the standard lexical baseline.",
        "Lexical matching cannot connect synonyms ('puppy' vs 'dog'); <b>dense retrieval</b> with learned embeddings and neural re-rankers handles meaning, often combined with BM25 as hybrid search.",
      ],
      code: `import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import linear_kernel

docs = ["Cats are small furry pets that purr.",
        "Dogs are loyal pets and love long walks.",
        "The robot vacuum cleans floors while you walk the dog.",
        "Rockets carry satellites into orbit around the planet."]
popularity = np.array([0.2, 1.0, 0.4, 0.6])        # e.g. scaled PageRank

vec = TfidfVectorizer(sublinear_tf=True, stop_words="english")  # tf=1+ln(c), smooth idf, L2 norm
D = vec.fit_transform(docs)
q = vec.transform(["loyal dog walk"])     # no stemming: "walks" does not match "walk"
cos = linear_kernel(q, D).ravel()                  # dot product = cosine (unit vectors)
m = 0.2
score = np.where(cos > 0, (1 - m) * cos + m * popularity, 0)
for i in np.argsort(-score):
    print(f"{score[i]:.3f}  {docs[i]}")`,
      read: [
        ["Manning, Raghavan and Schütze, Introduction to Information Retrieval", "https://nlp.stanford.edu/IR-book/"],
        ["scikit-learn: tf-idf term weighting", "https://scikit-learn.org/stable/modules/feature_extraction.html#tfidf-term-weighting"],
        ["Okapi BM25 (Wikipedia)", "https://en.wikipedia.org/wiki/Okapi_BM25"],
      ],
    },
  },
  "graph-gnn": {
    mid: "A <b>graph convolutional network (GCN)</b> classifies nodes by <b>message passing</b>: each layer averages a node's features with its neighbours' and applies a learned linear map and ReLU, <code>H' = ReLU(Â H W + b)</code>. Training uses <b>cross-entropy on the few labelled nodes only</b>, yet the unlabelled nodes still shape the result through the graph: <b>semi-supervised</b> learning. It works because of <b>homophily</b> (linked nodes tend to share a class); stacking too many layers causes <b>over-smoothing</b>.",
    pro: {
      math: "<p>With adjacency A and self-loops, the demo uses mean aggregation <code>Â = D̃<sup>−1</sup>(A + I)</code>, <code>D̃<sub>ii</sub> = 1 + deg(i)</code> (Kipf and Welling use the symmetric <code>D̃<sup>−½</sup>(A + I)D̃<sup>−½</sup></code>). Layer l: <code>H<sup>(l+1)</sup> = ReLU(Â H<sup>(l)</sup> W<sup>(l)</sup> + b<sup>(l)</sup>)</code>, with <code>H<sup>(0)</sup> = X</code> and a softmax output. Loss <code>L = −Σ<sub>i∈𝓛</sub> log softmax(Z<sub>i</sub>)<sub>y<sub>i</sub></sub></code> over the labelled set 𝓛.</p><p>L layers give an L-hop receptive field. As L grows, <code>Â<sup>L</sup>X</code> converges towards the walk's stationary distribution and all rows become alike: <b>over-smoothing</b>. The demo's baseline is the same network with <code>Â = I</code>, i.e. a plain MLP. Its graph links 20% of same-class pairs and 2.5% of cross-class pairs.</p>",
      notes: [
        "One layer costs O(|E| · f + |V| · f · f') with sparse Â, for f input and f' output features.",
        "On <b>heterophilous</b> graphs (links mostly between different classes) GCNs can underperform an MLP; architectures that separate self and neighbour features help.",
        "With few labels, 2 layers is usually best; deeper models need residual connections, normalisation (PairNorm) or decoupled propagation (APPNP).",
        "At scale: neighbour sampling (GraphSAGE), cluster batching, and libraries such as PyTorch Geometric and DGL. Attention-based GAT learns per-edge weights.",
        "The demo's numbers come from one 45-node graph averaged over 2 seeds, so small differences are noise.",
      ],
      code: `import networkx as nx, torch, torch.nn as nn

torch.manual_seed(0)
p = [[0.2, 0.025, 0.025], [0.025, 0.2, 0.025], [0.025, 0.025, 0.2]]
G = nx.stochastic_block_model([15, 15, 15], p, seed=0)
y = torch.tensor([G.nodes[v]["block"] for v in G])
A = torch.tensor(nx.to_numpy_array(G), dtype=torch.float32) + torch.eye(45)
A_hat = A / A.sum(1, keepdim=True)                      # D^-1 (A + I), mean aggregation
X = nn.functional.one_hot(y, 3).float() + 1.5 * torch.randn(45, 3)  # weak, noisy features
lab = torch.cat([torch.where(y == c)[0][:2] for c in range(3)])     # 2 labels per class
l1, l2 = nn.Linear(3, 16), nn.Linear(16, 3)
opt = torch.optim.Adam([*l1.parameters(), *l2.parameters()], lr=0.01, weight_decay=5e-4)
for epoch in range(200):
    out = A_hat @ l2(torch.relu(A_hat @ l1(X)))        # two rounds of message passing
    loss = nn.functional.cross_entropy(out[lab], y[lab])
    opt.zero_grad(); loss.backward(); opt.step()
mask = torch.ones(45, dtype=torch.bool); mask[lab] = False
print("accuracy on unlabelled nodes:", (out.argmax(1)[mask] == y[mask]).float().mean().item())`,
      read: [
        ["Kipf and Welling, Semi-Supervised Classification with Graph Convolutional Networks (2017)", "https://arxiv.org/abs/1609.02907"],
        ["Graph neural network (Wikipedia)", "https://en.wikipedia.org/wiki/Graph_neural_network"],
      ],
    },
  },
});
