// Level content for chapter "agents": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@agents": {
    mid: "<p>An <b>AI agent</b> wraps a model in a loop: decide what to do, call a <b>tool</b>, read the result, repeat until done. Around that loop sit <b>tool selection</b>, <b>memory</b> management for a limited context window, and <b>planning</b> with recovery when steps fail.</p>",
    pro: "<p>In LLM agents the policy π(action | transcript) is a language model; the transcript is the state, tools are the environment, and the context window bounds what the policy can see. The lessons isolate each component with transparent stand-ins: a ReAct loop with retries and budgets, a Naive Bayes tool router, three context policies (sliding window, extractive summary, TF-IDF retrieval), and STRIPS-style planning with uniform-cost search and replanning. Beyond: function calling with JSON schemas, retrieval-augmented generation with dense embeddings, hierarchical and multi-agent systems, and evaluation of long-horizon task success.</p>",
  },
  "agent-loop": {
    mid: "The <b>ReAct</b> pattern interleaves a <b>thought</b>, an <b>action</b> (a tool call with arguments) and an <b>observation</b> (the tool's output), appended to a transcript that conditions the next thought. Here a hand-written policy plays the model, but the loop is real: <b>retry</b> once on failure, then a <b>fallback tool</b>, then honestly give up, all within a <b>max-turns budget</b>.",
    pro: {
      math: "<p>Transcript after n turns: <code>τ<sub>n</sub> = (q, r<sub>1</sub>, a<sub>1</sub>, o<sub>1</sub>, …, r<sub>n</sub>, a<sub>n</sub>, o<sub>n</sub>)</code>, with reasoning r<sub>i</sub>, action a<sub>i</sub> and observation <code>o<sub>i</sub> = tool(a<sub>i</sub>)</code>. The policy samples <code>(r<sub>n+1</sub>, a<sub>n+1</sub>) ~ π(· | τ<sub>n</sub>)</code> until it emits a final answer or n reaches N<sub>max</sub>.</p><p>With independent tool failure probability p, one retry lowers failure to p², and a fallback with failure q to p²q, while the budget bounds cost at O(N<sub>max</sub>) model calls.</p>",
      notes: [
        "Each LLM turn rereads the whole transcript, so cost grows roughly quadratically with turns unless the context is trimmed or cached.",
        "Giving up honestly beats hallucinating an answer when tools fail.",
        "Production loops add timeouts, retries with exponential backoff, argument validation against a schema, and logging.",
        "Tools return strings; parsing them robustly (or returning structured JSON) avoids silent errors.",
        "Distinguish transient faults (retry) from permanent ones (switch tool or stop).",
      ],
      code: `import random
from datetime import date

def backup_days(a, b): return (date.fromisoformat(b) - date.fromisoformat(a)).days
def flaky_calendar(a, b):
    if random.random() < 0.5: raise TimeoutError("calendar timed out")
    return backup_days(a, b)

def run_agent(question, max_turns=6):
    tools, transcript, k, retried = [flaky_calendar, backup_days], [("question", question)], 0, False
    for turn in range(max_turns):
        transcript.append(("thought", f"need a day count; call {tools[k].__name__}"))
        try:
            obs = tools[k]("2026-01-01", "2026-03-01")
            return obs, transcript + [("observation", obs)]
        except Exception as e:
            transcript.append(("observation", f"error: {e}"))
            if not retried: retried = True                # retry once
            elif k + 1 < len(tools): k, retried = k + 1, False   # fall back
            else: break
    return "I could not find out.", transcript       # give up honestly

random.seed(3)
answer, log = run_agent("How many days from 1 Jan to 1 Mar 2026?")
print(answer, *log, sep="\\n  ")`,
      read: [
        ["Yao et al., ReAct: Synergizing Reasoning and Acting in Language Models (2022)", "https://arxiv.org/abs/2210.03629"],
      ],
    },
  },
  "agent-tools": {
    mid: "Choosing a tool is <b>text classification</b>. A <b>multinomial Naive Bayes</b> router treats a request as a <b>bag of words</b> and picks the tool with the highest posterior, using <b>add-one smoothing</b> for unseen words. Numbers become a <code>&lt;num&gt;</code> token so it generalises. Watch for the silent failure: the right-sounding tool answering the wrong question.",
    pro: {
      math: "<p>Posterior: <code>P(c | w<sub>1..n</sub>) ∝ P(c) Π<sub>i</sub> P(w<sub>i</sub> | c)</code>, computed as a sum of logs. Laplace-smoothed likelihood: <code>P(w | c) = (count(w, c) + 1) / (Σ<sub>w′</sub> count(w′, c) + |V|)</code>. Predict argmax<sub>c</sub>; the reported confidence is the normalised posterior.</p><p>The independence assumption double-counts correlated words, which pushes posteriors towards 0 or 1: Naive Bayes is usually <b>over-confident</b> even when its argmax is right.</p>",
      notes: [
        "Training is one counting pass, O(total tokens); prediction O(n·|C|).",
        "Normalising numbers and operators into <code>&lt;num&gt;</code> / <code>&lt;op&gt;</code> tokens is cheap feature engineering that generalises to unseen values.",
        "Measure accuracy on held-out requests; loud tool errors are easier to catch than silent wrong answers.",
        "Real systems let an LLM choose a function and write its arguments against a JSON schema (function calling); routers with embeddings are a cheap first stage.",
        "Toolformer showed a model can learn when to call tools from self-supervised data.",
      ],
      code: `import re
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.naive_bayes import MultinomialNB

def norm(s):
    s = re.sub(r"[0-9]+(?:[.][0-9]+)?", " NUM ", s.lower())
    return re.sub(r"[-+*/×÷]", " OP ", s)

train = [("what is 12 plus 7", "calculator"), ("multiply 3 by 9", "calculator"),
         ("15 * 4", "calculator"), ("what time is it", "clock"),
         ("tell me the time now", "clock"), ("what day is today", "clock"),
         ("capital of france", "lookup"), ("how tall is everest", "lookup"),
         ("who wrote hamlet", "lookup")]
texts, labels = zip(*train)
vec = CountVectorizer(preprocessor=norm)
nb = MultinomialNB(alpha=1.0).fit(vec.fit_transform(texts), labels)

for q in ["what is 81 divided by 9", "what is the time in the morning", "capital of japan"]:
    probs = nb.predict_proba(vec.transform([q]))[0]
    print(f"{q!r:36} -> {nb.classes_[probs.argmax()]} ({probs.max():.2f})")`,
      read: [
        ["scikit-learn: Naive Bayes", "https://scikit-learn.org/stable/modules/naive_bayes.html"],
        ["Schick et al., Toolformer: Language Models Can Teach Themselves to Use Tools (2023)", "https://arxiv.org/abs/2302.04761"],
        ["Jurafsky and Martin, Speech and Language Processing, ch. 4 (Naive Bayes)", "https://web.stanford.edu/~jurafsky/slp3/"],
      ],
    },
  },
  "agent-memory": {
    mid: "A model only sees its <b>context window</b>, so an agent needs a <b>memory policy</b>. <b>Keep-last-N</b> (sliding window) forgets early facts. <b>Summarise</b> compresses old turns, which is <b>lossy</b>. <b>Retrieval</b> (the idea behind <b>RAG</b>) stores everything and fetches the old turns most similar to the question using <b>TF-IDF</b> and <b>cosine similarity</b>.",
    pro: {
      math: "<p>TF-IDF weight: <code>tfidf(w, d) = tf(w, d) · (ln((N+1)/(df(w)+1)) + 1)</code>, where tf is the count in turn d, df the number of turns containing w, N the number of turns. Similarity <code>cos(q, d) = q·d / (‖q‖‖d‖)</code>; the top-3 older turns fill two thirds of the budget, recent turns the rest.</p><p>Formally, memory is a selection problem: choose a subset S of past turns with <code>Σ<sub>d∈S</sub> len(d) ≤ B</code> maximising the chance the answer-bearing line is in S. Recency, importance and relevance are three different scoring rules for that choice.</p>",
      notes: [
        "Sparse TF-IDF retrieval is O(|q|·postings) with an inverted index; dense retrieval uses embeddings and approximate nearest-neighbour indexes (FAISS, HNSW).",
        "Here a keyword reader stands in for the LLM; the score measures whether the right line reached the context, which is what memory controls.",
        "Facts early in a conversation are the first casualties of small windows.",
        "Even when a fact is in context, models use the middle of long contexts less reliably (\"lost in the middle\").",
        "Production memory mixes all three: recent turns, rolling summaries, and retrieval over a vector store, sometimes with importance scores.",
      ],
      code: `from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

chat = ["My name is Priya and my dog is called Biscuit.",
        "I live in Leeds.", "Lovely weather today.", "I had pasta for lunch.",
        "My locker code is 4417.", "Football practice is on Thursday.",
        "I like blue pens.", "The film was fun.", "We should play chess later."]
question = "What is my dog called?"
budget = 3

window = chat[-budget:]                                          # keep-last-N
vec = TfidfVectorizer(smooth_idf=True, sublinear_tf=False).fit(chat + [question])
sims = cosine_similarity(vec.transform([question]), vec.transform(chat[:-1]))[0]
retrieved = [chat[i] for i in sims.argsort()[::-1][:budget - 1]] + chat[-1:]

print("window:   ", any("Biscuit" in s for s in window))
print("retrieval:", any("Biscuit" in s for s in retrieved), retrieved[0])`,
      read: [
        ["Lewis et al., Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks (2020)", "https://arxiv.org/abs/2005.11401"],
        ["Liu et al., Lost in the Middle: How Language Models Use Long Contexts (2023)", "https://arxiv.org/abs/2307.03172"],
        ["scikit-learn: TF-IDF term weighting", "https://scikit-learn.org/stable/modules/feature_extraction.html#tfidf-term-weighting"],
      ],
    },
  },
  "agent-plan": {
    mid: "Actions have <b>preconditions</b>, <b>add effects</b>, <b>delete effects</b> and a cost, as in <b>STRIPS</b> planning; a state is a set of true facts. A <b>greedy</b> agent picks the cheapest useful action and can hit a <b>dead end</b>. A planner runs <b>uniform-cost search</b> over states to find the cheapest sequence, orders it with a <b>topological sort</b>, and <b>replans</b> from the current state when a step fails.",
    pro: {
      math: "<p>An action a = (pre, add, del, cost) is applicable in state s ⊆ F if <code>pre ⊆ s</code>, giving <code>s′ = (s \\ del) ∪ add</code>. Uniform-cost search expands states in order of path cost g(s) and returns the first goal state popped, where goal ⊆ s; this is optimal for non-negative costs.</p><p>The state space has up to 2<sup>|F|</sup> states, so search is exponential in the number of facts; heuristics such as h<sub>add</sub> or h<sub>FF</sub> (from delete relaxation) turn it into A*. Kahn's algorithm orders the plan's dependency DAG in O(V + E).</p>",
      notes: [
        "The demo shows search size: even small domains expand many states, which is why real planners need heuristics.",
        "Greedy never looks ahead: it can consume a non-replaceable resource (the bread) and strand itself.",
        "On failure: pay the cost, mark the action unavailable, search again from the current state. Agents should re-check the world after each step.",
        "Optimal only for the actions the planner knows about; an incomplete action model gives confident wrong plans.",
        "LLM agents often write a plan in text, then execute and replan in the same way; PDDL planners (Fast Downward) do the classical version at scale.",
      ],
      code: `import heapq, itertools

actions = {  # name: (preconditions, add, delete, cost)
    "get bread": (set(), {"bread"}, set(), 2), "toast bread": ({"bread"}, {"toast"}, {"bread"}, 1),
    "get butter": (set(), {"butter"}, set(), 1),
    "butter toast": ({"toast", "butter"}, {"breakfast"}, {"toast", "butter"}, 1),
    "buy pastry": (set(), {"breakfast"}, set(), 9),
}

def plan(start, goal, banned=()):                     # uniform-cost search over fact sets
    tie, frontier, seen = itertools.count(), [(0, 0, frozenset(start), [])], set()
    while frontier:
        g, _, s, path = heapq.heappop(frontier)
        if goal <= s: return g, path
        if s in seen: continue
        seen.add(s)
        for name, (pre, add, dele, c) in actions.items():
            if name not in banned and pre <= s:
                heapq.heappush(frontier, (g + c, next(tie), frozenset((s - dele) | add), path + [name]))

print(plan(set(), {"breakfast"}))
print("replan after 'get butter' fails:", plan({"toast"}, {"breakfast"}, banned={"get butter"}))`,
      read: [
        ["Stanford Research Institute Problem Solver, STRIPS (Wikipedia)", "https://en.wikipedia.org/wiki/Stanford_Research_Institute_Problem_Solver"],
        ["Topological sorting (Wikipedia)", "https://en.wikipedia.org/wiki/Topological_sorting"],
        ["Automated planning and scheduling (Wikipedia)", "https://en.wikipedia.org/wiki/Automated_planning_and_scheduling"],
      ],
    },
  },
});
