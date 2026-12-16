/* 기획 도우미 (대시보드용). scripts/planning.py와 같은 규칙: 기획 한 줄 → 예상 효과 범위 · QA 체크리스트.
   데이터는 biz-data(warroom.cases, risk.effects, ai.plan). 비용 0, Claude 없이 즉시 계산. */
(function (root) {
  const KIND = [["콜라보", /콜라보|collab/i], ["패스", /패스|pass/i], ["번들", /번들|패키지|bundle|package/i], ["기타", /할인|쿠폰|세일/]];
  const TARGET = [["복귀", /복귀|돌아온|컴백/], ["신규", /신규|뉴비|처음/], ["기존", /기존|고인물|현역/], ["전체", /전체|모든 유저/]];
  function parse(t, today) {
    const b = { title: t.split(/[,.\n]/)[0].trim().slice(0, 60) };
    const k = KIND.find(([, r]) => r.test(t)); if (k) b.kind = k[0];
    const g = TARGET.find(([, r]) => r.test(t)); if (g) b.target = g[0];
    let m = t.match(/(\d[\d,]*)\s*(원|칼리버|caliber)/i); if (m) { b.price = +m[1].replace(/,/g, ""); b.currency = m[2] === "원" ? "원" : "칼리버"; }
    m = t.match(/(?:(20\d\d)[-./])?(\d{1,2})[/.월-]\s*(\d{1,2})일?/);
    if (m) { const td = today || new Date(); let y = m[1] ? +m[1] : td.getFullYear(); let d = new Date(Date.UTC(y, +m[2] - 1, +m[3]));
      if (!m[1] && d < td) d = new Date(Date.UTC(y + 1, +m[2] - 1, +m[3])); if (!isNaN(d)) b.start = d.toISOString().slice(0, 10); }
    m = t.match(/(\d+)\s*(일|주)\s*(?:간|동안)?/); if (m) b.days = +m[1] * (m[2] === "주" ? 7 : 1);
    m = t.match(/목표(?:는|:)?\s*([^,.\n]+)/) || t.match(/(동접|DAU|복귀율|잔존|유지율|매출|구매율|ARPPU)[^,.\n]*/i); if (m) b.goal = (m[1] && /목표/.test(m[0]) ? m[1] : m[0]).trim();
    if (/부스트|성능|무기|재료|획득 확률|boost/i.test(t)) b.power = true;
    if (/보상\s*(하향|감소|축소)/.test(t)) b.reward_cut = true;
    if (/시즌\s*(시작|오픈|\d+\s*시작)/.test(t)) b.season_start = true;
    return b;
  }
  const q = (v, p) => { v = [...v].sort((a, b) => a - b); if (!v.length) return null; const k = (v.length - 1) * p, lo = Math.floor(k), hi = Math.min(lo + 1, v.length - 1); return Math.round((v[lo] + (v[hi] - v[lo]) * (k - lo)) * 10) / 10; };
  function pool(cases, kind, season) {
    const base = cases.filter(c => c.origin === "auto" && (c.features || []).includes("시즌 시작") === !!season);
    const same = base.filter(c => c.kind === kind);
    return same.filter(c => c.ccu_change_pct != null).length >= 3 ? [same, "같은 형식"] : [base, "형식 무관 (같은 형식 사례 3건 미만)"];
  }
  const range = (p, key) => { const v = p.map(c => c[key]).filter(x => x != null); return v.length ? { low: q(v, .1), mid: q(v, .5), high: q(v, .9), n: v.length } : null; };
  const sg = v => (v > 0 ? "+" : "") + v;
  function expectedEffect(text, D) {
    const b = typeof text === "string" ? parse(text) : text, cases = (D.warroom || {}).cases || [];
    const [p, basis] = pool(cases, b.kind, b.season_start), ccu = range(p, "ccu_change_pct"), neg = range(p, "neg7_pp");
    const eff = Object.fromEntries(((D.risk || {}).effects || []).map(e => [e.feature, e]));
    const adds = [["power", "유료 성능 상품"], ["reward_cut", "보상 하향"]].filter(([f, n]) => b[f] && eff[n]).map(([, n]) => ({ signal: n, neg7_add_pp: Math.round((eff[n].with_pp - eff[n].without_pp) * 10) / 10, n: eff[n].n }));
    let line = "비슷한 과거 사례가 없어 범위를 낼 수 없음";
    if (ccu) { line = `출시 달 동접 ${sg(ccu.low)}% ~ ${sg(ccu.high)}% (중앙 ${sg(ccu.mid)}%, ${ccu.n}건)`; if (neg) line += ` · 7일 비추천 ${sg(neg.low)} ~ ${sg(neg.high)}%p`; if (adds.length) line += " · 위험 신호 " + adds.map(a => `${a.signal} +${a.neg7_add_pp}%p`).join(", "); }
    return { brief: b, basis, ccu_change_pct: ccu, neg7_pp: neg, risk_adds: adds, line, backtest: ((D.ai || {}).plan || {}).backtest,
      cases: p.filter(c => c.ccu_change_pct != null).slice(-6).map(c => ({ id: c.id, date: c.date, kind: c.kind, ccu_change_pct: c.ccu_change_pct, neg7_pp: c.neg7_pp })),
      note: "10~90% 구간 · 월 단위 상관 · 매출 금액 아님", source: "사례 도서관 · 패치 리스크" };
  }
  function qaChecklist(text, D) {
    const b = typeof text === "string" ? parse(text) : text, P = (D.ai || {}).plan || {}, items = [];
    const add = (area, check, why = "", priority = "보통") => items.push({ area, check, why, priority });
    (P.required || []).filter(k => !b[k]).forEach(k => add("기획 확인", `${(P.label || {})[k] || k} 확정 (없으면 테스트 케이스를 못 씀)`, "기획 필드 누락", "높음"));
    ((P.kind_qa || {})[b.kind] || []).forEach(([a, c]) => add(a, c, `${b.kind} 형식 기본 항목`));
    if (b.target) add("대상", (P.target_qa || {})[b.target] || "대상 조건 경계값", "대상 조건은 경계값에서 자주 틀림", "높음");
    if (b.price) { const p = b.price.toLocaleString("en-US") + (b.currency || ""); add("결제", `가격 ${p} · 국가별 통화 환산·세금 표기 · 결제 실패/취소/환불 흐름`, "가격이 있는 상품", "높음"); add("표기", `상점·공지·배너의 가격 ${p}가 모두 같은지 (가격 변경 시 전부 교체)`, "가격 변경은 승인 대상"); }
    if (b.start) { add("기간", `시작 ${b.start} 00:00 / 종료 ${b.days || 7}일 뒤 · 서버 시간대(KST/UTC) 경계에서 노출·구매 확인`, "시간대 경계 오류 예방", "높음");
      const pt = ((D.warroom || {}).calendar || []).find(c => c.kind === "patch" && c.date >= b.start); if (pt) add("일정", `가까운 패치 ${pt.date} ${pt.name} 배포 후 회귀 테스트`, "패치와 같은 주면 함께 확인"); }
    if (b.power) add("밸런스", "성능 아이템 수치가 기획서와 같은지 · 무과금 경로와 격차", "성능 상품은 7일 비추천 악화 신호", "높음");
    if (b.reward_cut) add("보상", "기존 보상 하향 전후 지급량 비교 · 대체 보상 지급", "보상 하향은 7일 비추천 악화 신호", "높음");
    if (b.season_start) add("부하", "시즌 시작 첫날 동접 급증 대비 로그인·상점 부하", "시즌 시작 달 동접 +50% 내외");
    const seen = new Set();
    ((D.warroom || {}).cases || []).filter(c => b.kind && c.kind === b.kind && c.ccu_change_pct != null).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 3)
      .forEach(c => (c.lessons || []).forEach(l => { if (l.includes("→") && !seen.has(l)) { seen.add(l); add("과거 교훈", l.split("→").pop().trim() + ` (${c.id})`, l.split("→")[0].trim()); } }));
    add("공지", "CS 안내문·FAQ 준비 (구성·가격·기간·환불)", "출시 후 문의 대비");
    add("모니터링", "출시 후 7일 비추천 변화·동접 확인 (+10%p 넘으면 보상 조정 검토)", "이탈 선행지표");
    items.sort((x, y) => (x.priority === "높음" ? 0 : 1) - (y.priority === "높음" ? 0 : 1));
    return { brief: b, n: items.length, high: items.filter(i => i.priority === "높음").length, items, note: "규칙으로 만든 초안 · QA 담당자가 기획서와 대조해 확정" };
  }
  const api = { parse, expectedEffect, qaChecklist };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Planner = api;
})(typeof window !== "undefined" ? window : this);
