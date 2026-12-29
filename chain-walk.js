// つながりの線（chains.js）にそって、次の問題を選ぶ
// 決まり（持ち主の方針）：
// - 前の問題から線が出ている問題へ進む。分かれ道では、その日にまだ出ていない方へ進む。
// - 同じ問題は1日1回まで。線の先がすべてその日に出ていたら、まだ出ていない問題へランダムに飛ぶ。
// - はずした教科の問題（と、データを読めなかった問題）は、とばして線の先へ進む。
// - 新しい所から始めるときは、starts の問題（chains.js の START_QUESTIONS）を先に出す。なければ、ほかの問題から選ぶ。
// - 線の上にない問題は出さない。その日に出せる問題がなくなったら null を返す。
// 教科のことは知らない（まとまりは groupOf で受け取る）。保存もしない（記録は state に書くだけ）。
const ChainWalk = (() => {
  "use strict";
  // 端末の日付（YYYY-MM-DD）
  const dayOf = (date = new Date()) => {
    const two = n => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  };
  // 線のデータから、問題 id → [{ id: 次の問題, why: 理由 }] の表を作る
  function graph(chains) {
    const next = new Map();
    for (const { steps } of chains) steps.forEach((step, i) => {
      if (!next.has(step.q)) next.set(step.q, []);
      if (i) next.get(steps[i - 1].q).push({ id: step.q, why: step.why });
    });
    return next;
  }
  const seenDay = (state, id) => (state.seenOn && state.seenOn[id]) || "";

  // pool：今日えらべる教科の、線の上の問題。lastId：前の問題（なければ null）
  // starts：新しい所から始めるときに、先に出す問題の id
  // 返す mode：link＝前の問題と直接つながる／skip＝はずした教科をとばした先／start＝新しい所から
  function pick({ next, pool, lastId, lastGroup, state, day, rnd, groupOf, starts = [] }) {
    const open = new Map(pool.filter(q => next.has(q.id) && seenDay(state, q.id) !== day).map(q => [q.id, q]));
    if (!open.size) return null;
    const inPool = new Set(pool.map(q => q.id));
    const random = list => list[Math.floor(rnd() * list.length)];
    // しばらく出ていない問題（はじめての問題がいちばん先）にしぼってから、ランダムに選ぶ
    const oldest = ids => {
      const first = ids.map(id => seenDay(state, id)).sort()[0];
      return random(ids.filter(id => seenDay(state, id) === first));
    };
    if (lastId && next.has(lastId)) {
      const direct = next.get(lastId).filter(edge => open.has(edge.id));
      if (direct.length) {
        const id = oldest(direct.map(edge => edge.id));
        return { q: open.get(id), mode: "link", why: direct.find(edge => edge.id === id).why };
      }
      // はずした教科の問題だけを通りぬけて、いちばん近い問題をさがす（今日出た問題は通りぬけない）
      let ring = next.get(lastId).map(edge => edge.id).filter(id => !inPool.has(id));
      const passed = new Set(ring);
      while (ring.length) {
        const ahead = [...new Set(ring.flatMap(id => next.get(id).map(edge => edge.id)))];
        const found = ahead.filter(id => open.has(id));
        if (found.length) return { q: open.get(oldest(found)), mode: "skip", why: "" };
        ring = ahead.filter(id => !inPool.has(id) && !passed.has(id));
        ring.forEach(id => passed.add(id));
      }
    }
    // 飛ぶときは、同じまとまりが続かないように、前の問題とちがうまとまりを先にさがす。その中では starts の問題を先に出す
    const ids = [...open.keys()], other = ids.filter(id => groupOf(open.get(id)) !== lastGroup);
    const from = other.length ? other : ids, first = new Set(starts), begin = from.filter(id => first.has(id));
    return { q: open.get(oldest(begin.length ? begin : from)), mode: "start", why: "" };
  }

  // 答えたあとの記録。「つないだ数」は、直接つながる問題に正解したときだけ増やす。
  // ヒントを使った正解は、連続正解に足さない（0 にも戻さない）。
  function record(state, q, { ok, mode, hinted = false, day }) {
    state.attempts += 1;
    if (!ok) state.combo = 0;
    else {
      if (mode === "link") state.links += 1;
      if (!hinted) { state.combo += 1; state.best = Math.max(state.best, state.combo); }
    }
    state.recent = [...state.recent, q.label].slice(-12);
    state.recentIds = [...state.recentIds, q.id].slice(-50);
    // 前の問題と直接つながるときだけ続ける。start と skip は、つながって見えないように今回の問題だけにする
    state.trail = [...(mode === "link" ? state.trail || [] : []), q.label].slice(-3);
    state.seenOn = { ...state.seenOn, [q.id]: day };
    return state;
  }
  return { dayOf, graph, seenDay, pick, record };
})();
