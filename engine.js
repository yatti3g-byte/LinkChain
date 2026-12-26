// LinkChain のしくみ（教科のことは知らない）
// - 教科は subjects/*.js が LinkChain.addSubject({...}) で登録する。独立データは data/*.js に置き、読み込み側で変換する。
// - 教科と教科をつなぐ「つながり」は links.js の TAGS に書く（どの教科のどの言葉が、どのつながりに入るか）。
// - 記録は linkChainV1 だけに保存する。StudyDesk・GeoDrill の記録は読むだけで、書かない。
//
// 教科の形：
//   { id, name, color, group?, groupWeight?, groupMemberWeight?,
//     load(): Promise<boolean>   データを読み込む。読めなければ false（その教科は休む）
//     questions(opts): 問題の配列  [{ id, prompt, choices: [4つ], answer: 正解の番号, explain, label, tags: [つながりの id], grade?, gradeWeight? }]
//     weak(): Set<問題 id>        ほかのアプリでまちがえた問題（復習で先に出す）
//     bridge(q, from): 文字      ほかの教科から来たときに、問題文の前に付けるひとこと（なくてもよい）
//     practice(q): { url, text } か null   まちがえたときに、くわしく練習できるほかのアプリへの案内（なくてもよい） }
const LinkChain = (() => {
  "use strict";
  const KEY = "linkChainV1";
  // 復習・苦手の頻度は、教科や級に依存しない共通設定にする。
  const REVIEW_FIRST_INTERVAL = 50;
  const REVIEW_REPEAT_INTERVAL = 150;
  const REVIEW_MAX_MISSES = 2;
  const REVIEW_QUEUE_LIMIT = 30;
  const REVIEW_LIMIT = 1;
  const REVIEW_WINDOW = 50;
  const WEAK_EVERY = 50;
  const WEAK_REPEAT_WINDOW = 150;
  const subjects = [];
  const addSubject = s => { subjects.push(s); };

  // 独立した選択問題データの形式確認と id 重複除外を共通化する。
  // 最初の同一 id を残し、後続の同一 id は復習記録の混線を防ぐため除外する。
  function validUniqueChoiceItems(list) {
    if (!Array.isArray(list)) return [];
    const valid = list.filter(item => item
      && item.type === "choice"
      && typeof item.id === "string" && item.id.trim()
      && typeof item.question === "string" && item.question.trim()
      && typeof item.point === "string" && item.point.trim()
      && Array.isArray(item.choices) && item.choices.length === 4
      && item.choices.every(choice => typeof choice === "string")
      && typeof item.answer === "string" && item.choices.includes(item.answer));
    const seen = new Set();
    return valid.filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }

  // ---- 記録（読めない・こわれているときは、はじめからにする） ----
  const fresh = () => ({ v: 1, combo: 0, best: 0, links: 0, attempts: 0, recent: [], recentIds: [], recentBySubject: {}, themeRecent: [], themeCounts: {}, tagStreaks: {}, streakTag: null, tagStreak: 0, due: {}, miss: {}, subjects: null, weakEnabled: true, forceTaggedNext: false, modeRecent: [], recentEnglishWords: [], weakLastShown: {}, reviewScheduleVersion: 2, seenOn: {}, trail: [] });
  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      if (!v || typeof v !== "object" || Array.isArray(v)) return fresh();
      const needsReviewMigration = v.reviewScheduleVersion !== 2;
      const s = { ...fresh(), ...v };
      for (const k of ["combo", "best", "links", "attempts"]) s[k] = Number.isFinite(+s[k]) && +s[k] >= 0 ? Math.floor(+s[k]) : 0;
      if (!Array.isArray(s.recent)) s.recent = [];
      if (!Array.isArray(s.recentIds)) s.recentIds = [];
      s.recentIds = s.recentIds.filter(id => typeof id === "string").slice(-50);
      if (!Array.isArray(s.modeRecent)) s.modeRecent = [];
      s.modeRecent = s.modeRecent.filter(mode => ["link", "related", "weak", "new", "review"].includes(mode)).slice(-REVIEW_WINDOW);
      if (!Array.isArray(s.recentEnglishWords)) s.recentEnglishWords = [];
      s.recentEnglishWords = s.recentEnglishWords.slice(-50).map(word => typeof word === "string" ? word : null);
      if (!s.recentBySubject || typeof s.recentBySubject !== "object" || Array.isArray(s.recentBySubject)) s.recentBySubject = {};
      for (const [id, ids] of Object.entries(s.recentBySubject)) s.recentBySubject[id] = Array.isArray(ids) ? ids.filter(value => typeof value === "string").slice(-12) : [];
      if (!Array.isArray(s.themeRecent)) s.themeRecent = [];
      s.themeRecent = s.themeRecent.filter(tags => Array.isArray(tags)).slice(-300)
        .map(tags => [...new Set(tags.filter(tag => typeof tag === "string"))]);
      // テーマの出題数は直近300問だけを数え、古い保存データでは空から作り直す。
      s.themeCounts = {};
      for (const tags of s.themeRecent) for (const tag of tags) s.themeCounts[tag] = (s.themeCounts[tag] || 0) + 1;
      // 旧形式の歴史専用記録を、教科共通の記録へ移す。
      if (Array.isArray(s.historyRecentIds)) s.recentBySubject.history = [...new Set([...(s.recentBySubject.history || []), ...s.historyRecentIds])].slice(-6);
      delete s.historyRecentIds;
      if (!s.tagStreaks || typeof s.tagStreaks !== "object" || Array.isArray(s.tagStreaks)) {
        s.tagStreaks = {};
        if (typeof s.streakTag === "string" && Number.isInteger(s.tagStreak) && s.tagStreak > 0) s.tagStreaks[s.streakTag] = s.tagStreak;
      }
      for (const [tag, count] of Object.entries(s.tagStreaks)) {
        if (!Number.isInteger(count) || count < 0) delete s.tagStreaks[tag];
      }
      const longestTag = Object.entries(s.tagStreaks).sort((a, b) => b[1] - a[1])[0];
      s.streakTag = longestTag ? longestTag[0] : null;
      s.tagStreak = longestTag ? longestTag[1] : 0;
      for (const k of ["due", "miss"]) if (!s[k] || typeof s[k] !== "object" || Array.isArray(s[k])) s[k] = {};
      for (const [id, misses] of Object.entries(s.miss)) {
        const count = Number(misses);
        if (!Number.isFinite(count) || count < 1) delete s.miss[id];
        else s.miss[id] = Math.floor(count);
      }
      // 古い保存形式の復習予定は、まちがえた時点が分からないため現在の回数から新しい期限を付け直す。
      if (needsReviewMigration) {
        for (const id of Object.keys(s.miss)) {
          const misses = Number(s.miss[id]);
          if (!Number.isFinite(misses) || misses < 1) { delete s.miss[id]; delete s.due[id]; continue; }
          if (misses > REVIEW_MAX_MISSES) { delete s.due[id]; continue; }
          s.due[id] = s.attempts + (misses === 1 ? REVIEW_FIRST_INTERVAL : REVIEW_REPEAT_INTERVAL);
        }
        s.reviewScheduleVersion = 2;
      }
      for (const id of Object.keys(s.due)) if (!Object.prototype.hasOwnProperty.call(s.miss, id) || !(s.miss[id] > 0) || s.miss[id] > REVIEW_MAX_MISSES) delete s.due[id];
      // 復習予定が30問を超えたら、期限の古い予定から削除して新しい予定を残す。
      const dueEntries = Object.entries(s.due).filter(([, due]) => Number.isFinite(due)).sort((a, b) => a[1] - b[1]);
      s.due = Object.fromEntries(dueEntries.slice(-REVIEW_QUEUE_LIMIT));
      if (!s.weakLastShown || typeof s.weakLastShown !== "object" || Array.isArray(s.weakLastShown)) s.weakLastShown = {};
      for (const [id, shownAt] of Object.entries(s.weakLastShown)) {
        if (!Number.isFinite(shownAt) || shownAt < s.attempts - WEAK_REPEAT_WINDOW || shownAt > s.attempts) delete s.weakLastShown[id];
      }
      if (s.subjects !== null && !Array.isArray(s.subjects)) s.subjects = null;
      delete s.grade; // 英単語の級を選ぶ機能はなくした（古い記録の級は使わない）
      if (typeof s.weakEnabled !== "boolean") s.weakEnabled = true;
      // 線にそった出題の記録：seenOn は { 問題 id: 最後に答えた日 }、trail は続けてつないだ最近の3問
      const seenOn = s.seenOn && typeof s.seenOn === "object" && !Array.isArray(s.seenOn) ? s.seenOn : {};
      s.seenOn = Object.fromEntries(Object.entries(seenOn).filter(([, day]) => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)));
      s.trail = Array.isArray(s.trail) ? s.trail.filter(label => typeof label === "string").slice(-3) : [];
      if (typeof s.forceTaggedNext !== "boolean") s.forceTaggedNext = false;
      return s;
    } catch (e) { return fresh(); }
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; } }
  // ほかのアプリの記録を読むだけの関数（JSON でなければ null）
  function readOther(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }

  // ---- 次の問題の選び方 ----
  // 自分でまちがえた問題は50問後／150問後に復習。直近50問の2%（最大1問）を上限にする。
  // テーマのある苦手を優先し、テーマのない苦手の次は必ずテーマのある問題へ戻す。
  function pickNext({ pool, last, state, weak, rnd, weakEnabled = state.weakEnabled !== false, maxTagStreak = 10, maxThemeShare = 0.5, reviewLimit = REVIEW_LIMIT, reviewWindow = REVIEW_WINDOW, weakEvery = WEAK_EVERY, weakRepeatWindow = WEAK_REPEAT_WINDOW, weakAvoidRecent = true, subjectRecentLimit = 12, subjectRecentForAll = true, recentEnglishWordWindow = 50 }) {
    // linkOnly は通常候補から外し、直前の元問題と一致した「つながり」でだけ別に選ぶ。
    const linkOnlyPool = pool.filter(q => q.linkOnly);
    pool = pool.filter(q => !q.linkOnly);
    const recentIds = new Set(state.recentIds || []);
    const recentBySubject = state.recentBySubject || {};
    const gradedBySubject = new Map();
    const gradedPoolFor = subjectId => {
      if (!gradedBySubject.has(subjectId)) {
        gradedBySubject.set(subjectId, pool.filter(item => item.subject === subjectId
          && item.grade !== undefined && Number.isFinite(item.gradeWeight) && item.gradeWeight > 0));
      }
      return gradedBySubject.get(subjectId);
    };
    const subjectSizes = new Map();
    for (const q of pool) if (q.subject) subjectSizes.set(q.subject, (subjectSizes.get(q.subject) || 0) + 1);
    const smallestSubjectSize = Math.min(...subjectSizes.values());
    // 全教科で同じ問題を直近50問から避け、教科ごとの直近12問も避ける。英単語は英→日・日→英を同じ単語として直近50問から除外する。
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
    const pick = arr => arr.length ? arr[Math.floor(rnd() * arr.length)] : null;
    // グループは教科側の設定で決める。設定がない教科は、それぞれ独立したグループとして扱う。
    const subjectConfig = id => subjects.find(subject => subject.id === id);
    const groupOf = q => subjectConfig(q.subject)?.group || q.subject;
    const groupWeightOf = q => {
      const weight = Number(subjectConfig(q.subject)?.groupWeight);
      return Number.isFinite(weight) && weight > 0 ? weight : 1;
    };
    const memberWeightOf = q => {
      const weight = Number(subjectConfig(q.subject)?.groupMemberWeight);
      return Number.isFinite(weight) && weight > 0 ? weight : 1;
    };
    const weightedPick = entries => {
      if (!entries.length) return null;
      const weights = entries.map(([, questions]) => memberWeightOf(questions[0]));
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      let value = rnd() * total;
      const index = weights.findIndex(weight => (value -= weight) < 0);
      return entries[Math.max(0, index)][1];
    };
    // 同じグループ内の教科は groupMemberWeight で選ぶ。グループを選んだあとに級の重みも適用する。
    const pickSubjectPool = (candidates, weightedGroups = false) => {
      if (!candidates.length) return [];
      const groups = new Map();
      for (const q of candidates) {
        const key = groupOf(q);
        if (!groups.has(key)) groups.set(key, new Map());
        const bySubject = groups.get(key);
        if (!bySubject.has(q.subject)) bySubject.set(q.subject, []);
        bySubject.get(q.subject).push(q);
      }
      const entries = [...groups.entries()];
      let selected;
      if (weightedGroups) {
        const weights = entries.map(([, bySubject]) => groupWeightOf(bySubject.values().next().value[0]));
        const total = weights.reduce((sum, weight) => sum + weight, 0);
        let value = rnd() * total;
        let index = weights.findIndex(weight => (value -= weight) < 0);
        selected = entries[Math.max(0, index)];
      } else selected = pick(entries);
      // グループ内の教科も、データ側の groupMemberWeight で選ぶ。
      return weightedPick([...selected[1].entries()]);
    };
    const pickGradePool = (arr, weightField = "gradeWeight") => {
      if (!arr.length) return [];
      // 級の情報を持つ候補では、問題数に左右されず指定モードの級別重みで選ぶ。
      // 候補が一部の級に限られるときは、存在する級の重みを合計100%に正規化する。
      if (arr.every(q => q.grade !== undefined && Number.isFinite(q[weightField]) && q[weightField] > 0)) {
        const byGrade = new Map();
        for (const q of arr) {
          if (!byGrade.has(q.grade)) byGrade.set(q.grade, { weight: q[weightField], items: [] });
          byGrade.get(q.grade).items.push(q);
        }
        const grades = [...byGrade.values()];
        const total = grades.reduce((sum, grade) => sum + grade.weight, 0);
        let value = rnd() * total;
        for (const grade of grades) {
          value -= grade.weight;
          if (value < 0) return grade.items;
        }
      }
      return arr;
    };
    const pickQuestion = (arr, weightField = "gradeWeight") => pick(pickGradePool(arr, weightField));
    const pickBalanced = candidates => pickQuestion(pickSubjectPool(candidates, true));
    const themeWindow = (state.themeRecent || []).length;
    const overusedTheme = q => themeWindow > 0 && (q.tags || []).some(tag =>
      (state.themeCounts && state.themeCounts[tag] || 0) >= Math.max(1, Math.floor((themeWindow + 1) * maxThemeShare)));
    // まず候補から教科を選び、直近問題や上限に達したテーマを避ける場合も同じ教科の中で差し替える。
    // そのため、問題の入れ替えで教科ごとの出題数が大きく変わらない。
    const pickWithinSubject = (arr, { avoidPreviousTags = false, preferShared = false, preserveTags = false } = {}) => {
      const subjectPool = pickSubjectPool(arr, true);
      if (!subjectPool.length) return null;
      let q;
      if (subjectPool[0].grade !== undefined) {
        // リンク候補にある級を使い、候補がない級でリンク自体を切らない。
        q = pick(pickGradePool(subjectPool, "linkGradeWeight"));
      } else q = pick(subjectPool);
      if (!q) return null;
      const isAvoided = item => subjectRecent(item.subject).includes(item.id) || recentWord(item)
        || overusedTheme(item)
        || (avoidPreviousTags && (item.tags || []).some(tag => (last.tags || []).includes(tag)));
      if (!isAvoided(q)) return q;
      const alternatives = pool.concat(linkOnlyPool.filter(item => !breakThemeChain && item.wordLinkPairId === last?.id))
        .filter(item => item.subject === q.subject && fresh(item) && !isAvoided(item));
      const sameTags = alternatives.filter(item => {
        const a = [...(item.tags || [])].sort(), b = [...(q.tags || [])].sort();
        return a.length === b.length && a.every((tag, i) => tag === b[i]);
      });
      if (preferShared) {
        const shared = alternatives.filter(item => (item.tags || []).some(tag => (last?.tags || []).includes(tag)));
        const sameShared = sameTags.filter(item => (item.tags || []).some(tag => (last?.tags || []).includes(tag)));
        if (sameShared.length) return pickQuestion(sameShared, "linkGradeWeight");
        if (shared.length) return pickQuestion(shared, "linkGradeWeight");
        const taggedAlternatives = alternatives.filter(item => item.tags && item.tags.length);
        if (taggedAlternatives.length) return pickQuestion(taggedAlternatives, "linkGradeWeight");
        return q; // つながる候補群から、テーマのない問題へ入れ替えない。
      }
      if (preserveTags && sameTags.length) return pickQuestion(sameTags, "linkGradeWeight");
      return alternatives.length ? pickQuestion(alternatives, "linkGradeWeight") : q;
    };
    // 同じテーマが続きすぎたら、次はそのテーマと重ならない新しい問題へ切り替える。
    // 教科名・テーマ名に依存せず、タグの連続数だけで判断する。
    const breakThemeChain = state.tagStreak >= maxTagStreak && !!state.streakTag;
    // 「さっきの問題に出た」専用問題は、通常の link 候補と同じ抽選に加える。
    // 復習の期限は消さずに保留できる。直近50問に復習が1問あれば、ほかの問題を先に出す。
    const due = pool.filter(q => (state.miss[q.id] || 0) > 0 && (!last || q.id !== last.id) && !recentWord(q) && state.due[q.id] !== undefined && state.due[q.id] <= state.attempts)
      .sort((a, b) => state.due[a.id] - state.due[b.id]);
    if (due.length && reviewCount < reviewLimit) {
      const earliest = state.due[due[0].id];
      const sameDue = due.filter(q => state.due[q.id] === earliest);
      return { q: pickBalanced(sameDue), mode: "review" };
    }

    // テーマのない苦手を出した直後は、テーマのある問題を選んでつながりに戻す。
    const taggedFresh = pool.filter(q => fresh(q) && q.tags && q.tags.length);
    const pickBalancedFresh = (candidates, { preferShared = false, preserveGrade = false } = {}) => {
      const group = pickSubjectPool(candidates, true);
      if (!group.length) return null;
      let gradeGroup;
      if (preserveGrade && group[0].grade !== undefined) {
        const subjectPool = gradedPoolFor(group[0].subject);
        const selectedGrade = pickGradePool(subjectPool, "newGradeWeight")[0]?.grade;
        gradeGroup = group.filter(item => item.grade === selectedGrade);
        if (!gradeGroup.length) gradeGroup = subjectPool.filter(item =>
          item.grade === selectedGrade && fresh(item) && item.tags && item.tags.length);
      } else gradeGroup = pickGradePool(group, "weakGradeWeight");
      if (!gradeGroup.length) return null;
      const avoided = q => subjectRecent(q.subject).includes(q.id) || recentWord(q) || overusedTheme(q)
        || (breakThemeChain && (q.tags || []).some(tag => (last?.tags || []).includes(tag)));
      const available = gradeGroup.filter(q => !avoided(q));
      const shared = preferShared && !breakThemeChain && last?.tags?.length
        ? available.filter(q => (q.tags || []).some(tag => last.tags.includes(tag)))
        : [];
      const alternatives = shared.length ? shared : available;
      return pickQuestion(alternatives.length ? alternatives : gradeGroup);
    };
    // 新しい知識では、複数教科を選んでいるときだけテーマ付き80%・テーマなし20%を目安にする。
    // 1教科だけならテーマの有無で候補をしぼらず、全問題を選べるようにする。
    const pickNewKnowledge = candidates => {
      if (!candidates.length) return null;
      // 新しい知識では、教科設定の groupWeight でグループを選び、同じグループ内の教科は groupMemberWeight に従って選ぶ。
      const group = pickSubjectPool(candidates, true);
      if (!group.length) return null;
      // テーマ付き／なしを分ける前に級を決め、テーマの偏りで級の割合が崩れないようにする。
      const gradeGroup = pickGradePool(group, "newGradeWeight");
      const recentSafe = items => items.filter(q => !subjectRecent(q.subject).includes(q.id) && !recentWord(q));
      const eligible = items => items.filter(q => !subjectRecent(q.subject).includes(q.id) && !recentWord(q)
        && !overusedTheme(q)
        && !(breakThemeChain && (q.tags || []).some(tag => (last?.tags || []).includes(tag))));
      // 1グループだけなら、テーマの有無やテーマの出題上限で候補をしぼらない。
      const groupCount = new Set(candidates.map(groupOf)).size;
      if (groupCount === 1) {
        const available = recentSafe(gradeGroup);
        return pickQuestion(available.length ? available : gradeGroup);
      }
      const tagged = gradeGroup.filter(q => q.tags && q.tags.length);
      const untagged = gradeGroup.filter(q => !q.tags || !q.tags.length);
      if (!tagged.length || !untagged.length) {
        const available = eligible(gradeGroup);
        return pickQuestion(available.length ? available : gradeGroup);
      }
      const preferred = rnd() < 0.8 ? tagged : untagged;
      const primary = eligible(preferred);
      if (primary.length) return pickQuestion(primary);
      // 選んだ種類がすべて直近・上限対象なら、同じ教科の反対側の種類へ広げる。
      const other = eligible(preferred === tagged ? untagged : tagged);
      if (other.length) return pickQuestion(other);
      const recent = recentSafe(gradeGroup);
      return pickQuestion(recent.length ? recent : gradeGroup);
    };
    if (state.forceTaggedNext && taggedFresh.length) {
      const q = pickBalancedFresh(taggedFresh, { preserveGrade: true });
      if (q) return { q, mode: "new" };
    }

    // 50問に1回を目安に、ほかのアプリの苦手を復習する。
    // 前の問題とテーマがつながる苦手を優先するが、mode は weak のままにして
    // 「つないだ数」の意味（通常の link 出題だけ）を変えない。
    if (weakEnabled && weakEvery > 0 && state.attempts % weakEvery === weakEvery - 1) {
      const lastWeakShown = state.weakLastShown || {};
      const others = pool.filter(q => weak.has(q.id)
        && (!weakAvoidRecent || (!recentIds.has(q.id) && !recentWord(q) && (!last || q.id !== last.id)))
        && (!weakRepeatWindow || lastWeakShown[q.id] === undefined || state.attempts - lastWeakShown[q.id] >= weakRepeatWindow));
      if (others.length) {
        const q = pickBalancedFresh(others, { preferShared: true });
        if (q) return { q, mode: "weak" };
      }
    }
    if (last) {
      const share = q => q.tags && q.tags.some(t => (last.tags || []).includes(t));
      const cross = pool.concat(linkOnlyPool).filter(q => fresh(q) && q.subject !== last.subject && (
        q.linkOnly
          ? (!breakThemeChain && q.wordLinkPairId === last.id
            && !subjectRecent(q.subject).includes(q.id) && !overusedTheme(q))
          : share(q)
      ));
      if (cross.length) {
        const q = pickWithinSubject(cross, { avoidPreviousTags: breakThemeChain, preferShared: !breakThemeChain });
        if (q) {
          const via = q.linkOnly
            ? "wordLink:" + q.wordLinkPairId + ":" + q.word
            : (last.tags || []).find(t => q.tags && q.tags.includes(t));
          if (!breakThemeChain && via && !overusedTheme(q) && !subjectRecent(q.subject).includes(q.id)) return { q, mode: "link", via };
          return { q, mode: "new" };
        }
      }
      const same = pool.filter(q => fresh(q) && q.subject === last.subject && share(q));
      if (same.length) {
        const q = pickWithinSubject(same, { avoidPreviousTags: breakThemeChain, preferShared: !breakThemeChain });
        if (q) {
          const via = last.tags.find(t => q.tags && q.tags.includes(t));
          if (!breakThemeChain && via && !overusedTheme(q) && !(recentBySubject[q.subject] || []).includes(q.id)) return { q, mode: "related", via };
          return { q, mode: "new" };
        }
      }
    }
    // つながる相手がないときも、テーマのない問題を「新しい知識」として出す。
    // 複数教科なら教科を等確率で選び、その中でテーマ付き80%・テーマなし20%を目安にする。
    // テーマのない苦手の直後だけは、上でテーマ付き問題に限定してつながりへ戻す。
    const cand = pool.filter(fresh);
    return { q: pickNewKnowledge(cand.length ? cand : pool), mode: "new" };
  }

  // 答えたあとの記録の更新。最初のまちがいは50問後、復習でもまちがえたら150問後に再度出す。2回復習したら予定には戻さない。
  // linked は、直前の問題から別の教科へつなぐ問題として出題したときだけ true。つないだ数は正解したときだけ増やす。
  // hinted は、ヒント（まちがいの答えを2つ消す）を使ったとき true。正解でも連続正解には足さない（0 にも戻さない）。
  function record(state, q, ok, linked = false, hinted = false, mode = "new", via = null, settings = {}) {
    state.attempts += 1;
    if (linked && ok) state.links += 1;
    if (ok) {
      if (!hinted) { state.combo += 1; state.best = Math.max(state.best, state.combo); }
      delete state.miss[q.id];
      delete state.due[q.id];
    } else {
      state.combo = 0;
      // 専用の「さっきの問題」自体は復習にせず、通常の英語問題だけを復習対象にする。
      if (!q.linkOnly) {
        state.miss[q.id] = (state.miss[q.id] || 0) + 1;
        const maxMisses = settings.reviewMaxMisses ?? REVIEW_MAX_MISSES;
        if (state.miss[q.id] <= maxMisses) {
          const firstInterval = settings.reviewFirstInterval ?? REVIEW_FIRST_INTERVAL;
          const repeatInterval = settings.reviewRepeatInterval ?? REVIEW_REPEAT_INTERVAL;
          state.due[q.id] = state.attempts + (state.miss[q.id] === 1 ? firstInterval : repeatInterval);
          const queueLimit = settings.reviewQueueLimit ?? REVIEW_QUEUE_LIMIT;
          const dueEntries = Object.entries(state.due).sort((a, b) => a[1] - b[1]);
          state.due = Object.fromEntries(dueEntries.slice(-queueLimit));
        } else delete state.due[q.id];
      }
    }
    state.recent = [...state.recent, q.label].slice(-12);
    state.recentIds = [...(state.recentIds || []), q.id].slice(-50);
    if (q.subject) {
      state.recentBySubject = state.recentBySubject || {};
      state.recentBySubject[q.subject] = [...(state.recentBySubject[q.subject] || []), q.id].slice(-12);
    }
    state.modeRecent = [...(state.modeRecent || []), mode].slice(-REVIEW_WINDOW);
    // linkOnly は直前問題の文脈で出す専用出題。通常の英単語の直近履歴には加えず、級別候補を偏らせない。
    state.recentEnglishWords = [...(state.recentEnglishWords || []), q.subject === "english" && !q.linkOnly ? q.word || null : null].slice(-50);
    if (mode === "weak") {
      state.weakLastShown = state.weakLastShown || {};
      state.weakLastShown[q.id] = state.attempts;
      for (const [id, shownAt] of Object.entries(state.weakLastShown)) if (shownAt < state.attempts - WEAK_REPEAT_WINDOW) delete state.weakLastShown[id];
    }
    state.themeCounts = state.themeCounts || {};
    const currentTags = [...new Set(q.tags || [])];
    if (mode === "weak" && currentTags.length === 0) state.forceTaggedNext = true;
    else if (currentTags.length > 0) state.forceTaggedNext = false;
    const themeRecent = state.themeRecent || [];
    // 直近300問から外れたテーマの数を減らし、出題割合を長期に固定しない。
    if (themeRecent.length >= 300) {
      const removed = themeRecent.shift();
      for (const tag of removed) {
        state.themeCounts[tag] = Math.max(0, (state.themeCounts[tag] || 0) - 1);
        if (!state.themeCounts[tag]) delete state.themeCounts[tag];
      }
    }
    themeRecent.push(currentTags);
    state.themeRecent = themeRecent;
    for (const tag of currentTags) state.themeCounts[tag] = (state.themeCounts[tag] || 0) + 1;
    // 教科や出題モードではなく、前後の問題が共有する各テーマの連続数を記録する。
    const nextTagStreaks = {};
    for (const tag of currentTags) nextTagStreaks[tag] = (state.tagStreaks && state.tagStreaks[tag] || 0) + 1;
    state.tagStreaks = nextTagStreaks;
    const longestTag = Object.entries(nextTagStreaks).sort((a, b) => b[1] - a[1])[0];
    state.streakTag = longestTag ? longestTag[0] : null;
    state.tagStreak = longestTag ? longestTag[1] : 0;
    // 未復習のまちがいは削除しない。正解したときだけ miss/due を消す。
    return state;
  }

  const shuffle = (a, rnd) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // スクリプトを1つ読み込む（読めなければ false）
  const loadScript = src => new Promise(res => {
    const s = document.createElement("script");
    s.src = src; s.onload = () => res(true); s.onerror = () => res(false);
    document.head.appendChild(s);
  });

  return { KEY, subjects, addSubject, validUniqueChoiceItems, load, save, fresh, readOther, pickNext, record, shuffle, loadScript };
})();
if (typeof module !== "undefined") module.exports = LinkChain;
