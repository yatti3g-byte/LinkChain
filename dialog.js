// ダイアログ（<dialog>）の閉じ方をそろえる部品。ページの中の <dialog> すべてに自動で効く。
// DugoutTools・StudyDesk と同じ決まり（コードはこのアプリの中に持つ）。保存や通信はしない。
//
// - 右上の ✕・戻る（Android の戻るボタン、iPhone のスワイプなど）・Esc キー・外側（暗いところ）で閉じる
// - 入力や確認の画面（data-form を付けた所が見えている間）は、外側を押しても閉じない（途中のものを消さないため）
// - 戻るは、いちばん上のダイアログだけを閉じる。もう一度戻ると、前のページへ行く
// この部品が読めなくても、✕・「やめる」・Esc では閉じられる。
(() => {
  "use strict";
  // 開くと履歴を1つ足し（アドレスは変えない）、✕ などで閉じたら足した分を戻す
  const KEY = "dialogDepth", dialogs = [];
  let stack = [], depth = 0, moving = 0, timer = 0, leaving = 0, scrollMode = "auto", canHistory = !!(window.history && history.pushState);
  const stateDepth = () => { const s = history.state; return s && typeof s === "object" && s[KEY] > 0 ? s[KEY] : 0; };

  function push() {
    const s = history.state && typeof history.state === "object" ? { ...history.state } : {};
    try {
      // 履歴を戻したときに、ブラウザがスクロールの位置を開く前に戻さないようにする
      if (!depth) { scrollMode = history.scrollRestoration; history.scrollRestoration = "manual"; }
      s[KEY] = depth + 1; history.pushState(s, ""); depth++; return true;
    } catch (e) { canHistory = false; return false; }
  }
  // 足した履歴の数を、開いているダイアログの数にそろえる
  function settle() {
    if (!canHistory || moving || leaving) return;
    while (depth < stack.length) if (!push()) return;
    // 閉じてすぐ別のダイアログを開くことがあるので、少し待ってから戻す
    if (depth > stack.length && !timer) timer = setTimeout(() => {
      timer = 0;
      if (moving || leaving || depth <= stack.length) return;
      // 戻る処理の知らせ（popstate）が来ないときのために、時間でも元に戻す
      moving = setTimeout(() => { moving = 0; depth = stateDepth(); settle(); }, 1000);
      history.go(stack.length - depth);
    }, 0);
  }
  function sync() {
    stack = stack.filter(d => d.open);
    dialogs.forEach(d => { if (d.open && !stack.includes(d)) stack.push(d); });
    settle();
  }

  addEventListener("popstate", () => {
    depth = stateDepth();
    if (!depth) history.scrollRestoration = scrollMode;
    if (moving) { clearTimeout(moving); moving = 0; }                                    // この部品が戻した分
    else while (stack.length > depth) { const d = stack.pop(); if (d.open) d.close(); }  // 利用者が戻った分
    sync();
  });
  // 閉じるのと同時に別のページへ移る・読み込み直すとき：履歴を戻すと、その移動を取り消してしまうので戻さない
  const stay = () => { clearTimeout(leaving); leaving = 0; settle(); };
  const leave = () => { clearTimeout(leaving); leaving = setTimeout(stay, 3000); };
  addEventListener("beforeunload", leave);
  if (window.navigation && navigation.addEventListener) navigation.addEventListener("navigate", e => {
    if (e.navigationType !== "traverse" && !e.hashChange && !e.destination.sameDocument && e.downloadRequest == null) leave();
  });
  addEventListener("pageshow", e => { if (e.persisted) { depth = stateDepth(); stay(); } });
  // 開いたまま読み込み直したとき：ダイアログはもう無いので、足した分を戻す
  if (canHistory) depth = stateDepth();
  if (depth) addEventListener("load", settle);

  const isForm = d => d.matches("[data-form]") || [...d.querySelectorAll("[data-form]")].some(x => x.offsetParent !== null);
  function setup(d) {
    dialogs.push(d);
    new MutationObserver(sync).observe(d, { attributes: true, attributeFilter: ["open"] });
    d.addEventListener("click", e => { if (e.target === d && !isForm(d)) d.close(); });
  }
  const setupAll = () => document.querySelectorAll("dialog").forEach(setup);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setupAll); else setupAll();
})();
