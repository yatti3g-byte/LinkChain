// main の変更前ロジック。tools/check.mjs の同条件シミュレーションで比較するためだけに使う。
  function pickNextBeforeBalance({ pool, last, state, weak, rnd, weakEnabled = state.weakEnabled !== false, maxTagStreak = 10, maxThemeShare = 0.5, reviewLimit = 3, reviewWindow = 20, subjectRecentLimit = 12, subjectRecentForAll = true, recentEnglishWordWindow = 50, newKnowledgeWeights = { english: 2, civics: 3, kokugo: 1 } }) {
    const recentIds = new Set(state.recentIds || []);
    const recentBySubject = state.recentBySubject || {};
    const subjectSizes = new Map();
    for (const q of pool) if (q.subject) subjectSizes.set(q.subject, (subjectSizes.get(q.subject) || 0) + 1);
    const smallestSubjectSize = Math.min(...subjectSizes.values());
    // 全教科で直近12問を避ける。英単語は英→日・日→英を同じ単語として直近50問から除外する。
    const subjectRecent = subject => {
      if (subjectRecentForAll) return (recentBySubject[subject] || []).slice(-subjectRecentLimit);
      return (subjectSizes.get(subject) || Infinity) <= smallestSubjectSize * 1.2
        ? (recentBySubject[subject] || []).slice(-6) : [];
    };
    const recentWord = q => recentEnglishWordWindow > 0 && q.subject === "english" && q.word
      && (state.recentEnglishWords || []).slice(-recentEnglishWordWindow).includes(q.word);
    const reviewCount = (state.modeRecent || []).slice(-reviewWindow).filter(mode => mode === "review").length;
    const reviewCapped = reviewCount >= reviewLimit;
    const pendingDue = q => (state.miss[q.id] || 0) > 0 && state.due[q.id] !== undefined && state.due[q.id] <= state.attempts;
    const fresh = q => !recentIds.has(q.id) && !recentWord(q) && !pendingDue(q) && (!last || q.id !== last.id);
    const pick = arr => arr[Math.floor(rnd() * arr.length)];
    const themeWindow = (state.themeRecent || []).length;
    const overusedTheme = q => themeWindow > 0 && (q.tags || []).some(tag =>
      (state.themeCounts && state.themeCounts[tag] || 0) >= Math.max(1, Math.floor((themeWindow + 1) * maxThemeShare)));
    // まず候補から教科を選び、直近問題や上限に達したテーマを避ける場合も同じ教科の中で差し替える。
    // そのため、問題の入れ替えで教科ごとの出題数が大きく変わらない。
    const pickWithinSubject = (arr, { avoidPreviousTags = false, preferShared = false, preserveTags = false } = {}) => {
      const q = pick(arr);
      const isAvoided = item => subjectRecent(item.subject).includes(item.id) || recentWord(item)
        || overusedTheme(item)
        || (avoidPreviousTags && (item.tags || []).some(tag => (last.tags || []).includes(tag)));
      if (!isAvoided(q)) return q;
      const alternatives = pool.filter(item => item.subject === q.subject && fresh(item) && !isAvoided(item));
      const sameTags = alternatives.filter(item => {
        const a = [...(item.tags || [])].sort(), b = [...(q.tags || [])].sort();
        return a.length === b.length && a.every((tag, i) => tag === b[i]);
      });
      if (preferShared) {
        const shared = alternatives.filter(item => (item.tags || []).some(tag => (last?.tags || []).includes(tag)));
        const sameShared = sameTags.filter(item => (item.tags || []).some(tag => (last?.tags || []).includes(tag)));
        if (sameShared.length) return pick(sameShared);
        if (shared.length) return pick(shared);
        const taggedAlternatives = alternatives.filter(item => item.tags && item.tags.length);
        if (taggedAlternatives.length) return pick(taggedAlternatives);
        return q; // つながる候補群から、テーマのない問題へ入れ替えない。
      }
      if (preserveTags && sameTags.length) return pick(sameTags);
      return alternatives.length ? pick(alternatives) : q;
    };
    // 同じテーマが続きすぎたら、次はそのテーマと重ならない新しい問題へ切り替える。
    // 教科名・テーマ名に依存せず、タグの連続数だけで判断する。
    const breakThemeChain = state.tagStreak >= maxTagStreak && !!state.streakTag;
    // 復習の期限は消さずに保留できる。直近20問に復習が3問あれば、ほかの問題を先に出す。
    const due = pool.filter(q => (state.miss[q.id] || 0) > 0 && (!last || q.id !== last.id) && !recentWord(q) && state.due[q.id] !== undefined && state.due[q.id] <= state.attempts)
      .sort((a, b) => state.due[a.id] - state.due[b.id]);
    if (due.length && reviewCount < reviewLimit) return { q: due[0], mode: "review" };

    // テーマのない苦手を出した直後は、テーマのある問題を選んでつながりに戻す。
    const taggedFresh = pool.filter(q => fresh(q) && q.tags && q.tags.length);
    const pickBalanced = candidates => {
      if (!candidates.length) return null;
      const bySubject = new Map();
      for (const q of candidates) {
        if (!bySubject.has(q.subject)) bySubject.set(q.subject, []);
        bySubject.get(q.subject).push(q);
      }
      // 先に教科を等しい確率で選び、その教科の中だけで直近・テーマ上限を避ける。
      const group = pick([...bySubject.values()]);
      const avoided = q => subjectRecent(q.subject).includes(q.id) || recentWord(q) || overusedTheme(q)
        || (breakThemeChain && (q.tags || []).some(tag => (last?.tags || []).includes(tag)));
      const alternatives = group.filter(q => !avoided(q));
      return pick(alternatives.length ? alternatives : group);
    };
    // 新しい知識では、複数教科を選んでいるときだけテーマ付き80%・テーマなし20%を目安にする。
    // 1教科だけならテーマの有無で候補をしぼらず、全問題を選べるようにする。
    const pickNewKnowledge = candidates => {
      if (!candidates.length) return null;
      const bySubject = new Map();
      for (const q of candidates) {
        if (!bySubject.has(q.subject)) bySubject.set(q.subject, []);
        bySubject.get(q.subject).push(q);
      }
      // つながりが切れたときは、短い問題を多く解ける英語は2倍、国語は標準（1倍）の重みで選ぶ。
      const weightedGroups = [...bySubject.entries()].flatMap(([id, items]) => Array(Math.max(1, newKnowledgeWeights[id] || 1)).fill(items));
      const group = pick(weightedGroups);
      const recentSafe = items => items.filter(q => !subjectRecent(q.subject).includes(q.id) && !recentWord(q));
      const eligible = items => items.filter(q => !subjectRecent(q.subject).includes(q.id) && !recentWord(q)
        && !overusedTheme(q)
        && !(breakThemeChain && (q.tags || []).some(tag => (last?.tags || []).includes(tag))));
      // 1教科だけなら、テーマの有無やテーマの出題上限で候補をしぼらない。
      if (bySubject.size === 1) {
        const available = recentSafe(group);
        return pick(available.length ? available : group);
      }
      const tagged = group.filter(q => q.tags && q.tags.length);
      const untagged = group.filter(q => !q.tags || !q.tags.length);
      if (!tagged.length || !untagged.length) {
        const available = eligible(group);
        return pick(available.length ? available : group);
      }
      const preferred = rnd() < 0.8 ? tagged : untagged;
      const primary = eligible(preferred);
      if (primary.length) return pick(primary);
      // 選んだ種類がすべて直近・上限対象なら、同じ教科の反対側の種類へ広げる。
      const other = eligible(preferred === tagged ? untagged : tagged);
      if (other.length) return pick(other);
      const recent = recentSafe(group);
      return pick(recent.length ? recent : group);
    };
    if (state.forceTaggedNext && taggedFresh.length) {
      return { q: pickBalanced(taggedFresh), mode: "new" };
    }

    // 8問に1回を目安に、ほかのアプリの苦手を復習する。
    // 前の問題とテーマがつながる苦手を優先するが、mode は weak のままにして
    // 「つないだ数」の意味（通常の link 出題だけ）を変えない。
    if (weakEnabled && state.attempts % 8 === 7) {
      const others = pool.filter(q => fresh(q) && weak.has(q.id));
      if (others.length) {
        const shared = !breakThemeChain && last && last.tags && last.tags.length
          ? others.filter(q => (q.tags || []).some(tag => last.tags.includes(tag))) : [];
        const crossShared = shared.filter(q => q.subject !== last.subject);
        const q = pickBalanced(crossShared.length ? crossShared : shared.length ? shared : others);
        if (q) return { q, mode: "weak" };
      }
    }
    if (last && last.tags && last.tags.length) {
      const share = q => q.tags && q.tags.some(t => last.tags.includes(t));
      const cross = pool.filter(q => fresh(q) && q.subject !== last.subject && share(q));
      if (cross.length) {
        const q = pickWithinSubject(cross, { avoidPreviousTags: breakThemeChain, preferShared: !breakThemeChain });
        const via = last.tags.find(t => q.tags && q.tags.includes(t));
        if (!breakThemeChain && via && !overusedTheme(q) && !subjectRecent(q.subject).includes(q.id)) return { q, mode: "link", via };
        return { q, mode: "new" };
      }
      const same = pool.filter(q => fresh(q) && q.subject === last.subject && share(q));
      if (same.length) {
        const q = pickWithinSubject(same, { avoidPreviousTags: breakThemeChain, preferShared: !breakThemeChain });
        const via = last.tags.find(t => q.tags && q.tags.includes(t));
        if (!breakThemeChain && via && !overusedTheme(q) && !(recentBySubject[q.subject] || []).includes(q.id)) return { q, mode: "related", via };
        return { q, mode: "new" };
      }
    }
    // つながる相手がないときも、テーマのない問題を「新しい知識」として出す。
    // 複数教科なら教科を等確率で選び、その中でテーマ付き80%・テーマなし20%を目安にする。
    // テーマのない苦手の直後だけは、上でテーマ付き問題に限定してつながりへ戻す。
    const cand = pool.filter(fresh);
    return { q: pickNewKnowledge(cand.length ? cand : pool), mode: "new" };
  }
