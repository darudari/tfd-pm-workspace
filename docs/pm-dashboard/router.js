/* 질문 오케스트레이터 (대시보드용). scripts/orchestrator.py와 같은 규칙.
   질문 → 가드레일 → 날짜 해석 → 전문 에이전트 라우팅 → 분석 계획 → 시스템 프롬프트.
   node(테스트)와 브라우저(window.Router) 둘 다에서 쓴다. 비용 0. */
(function (root) {
  const pad = n => String(n).padStart(2, "0");
  // 날짜는 KST 기준 {y,m,d}를 UTC Date로 다룬다
  const D = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
  const iso = d => d.toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(d.getTime() + n * 864e5);
  const monthEnd = (y, m) => D(y, m + 1, 0);
  const shiftMonth = (d, k) => D(d.getUTCFullYear(), d.getUTCMonth() + 1 + k, 1);
  const todayKst = now => { const k = new Date((now || new Date()).getTime() + 9 * 3600e3); return D(k.getUTCFullYear(), k.getUTCMonth() + 1, k.getUTCDate()); };
  const weekday = d => (d.getUTCDay() + 6) % 7; // 월=0

  function parseDates(q, S, t) {
    q = q.replace(/ /g, "");
    let r = null, m;
    if (q.includes("어제")) { const d = addDays(t, -1); r = [d, d, "어제"]; }
    else if (/오늘|지금|현재/.test(q)) r = [t, t, "오늘"];
    else if ((m = q.match(/최근(\d+)(일|주|개월|달)/))) {
      const n = +m[1], u = m[2];
      const s = u === "일" ? addDays(t, -n) : u === "주" ? addDays(t, -7 * n) : shiftMonth(t, -n);
      r = [s, t, `최근 ${n}${u}`];
    }
    else if (q.includes("이번주")) r = [addDays(t, -weekday(t)), t, "이번 주"];
    else if (q.includes("지난주")) { const s = addDays(t, -weekday(t) - 7); r = [s, addDays(s, 6), "지난주"]; }
    else if (q.includes("이번달")) r = [D(t.getUTCFullYear(), t.getUTCMonth() + 1, 1), t, "이번 달"];
    else if (q.includes("지난달")) { const s = shiftMonth(t, -1); r = [s, monthEnd(s.getUTCFullYear(), s.getUTCMonth() + 1), "지난달"]; }
    else if (q.includes("올해")) r = [D(t.getUTCFullYear(), 1, 1), t, "올해"];
    else if (q.includes("작년")) { const y = t.getUTCFullYear() - 1; r = [D(y, 1, 1), D(y, 12, 31), "작년"]; }
    else if ((m = q.match(/(20\d\d)[-.년]?(\d{1,2})월?/))) {
      const y = +m[1], mo = +m[2];
      if (mo >= 1 && mo <= 12) r = [D(y, mo, 1), monthEnd(y, mo), `${y}-${pad(mo)}`];
    }
    else if ((m = q.match(/(?<!\d)(\d{1,2})월/))) {
      const mo = +m[1], ty = t.getUTCFullYear(), tm = t.getUTCMonth() + 1;
      if (mo >= 1 && mo <= 12) { const y = mo <= tm ? ty : ty - 1; r = [D(y, mo, 1), monthEnd(y, mo), `${y}-${pad(mo)}`]; }
    }
    if (!r) return null;
    let [start, end, label] = r, clamped = false;
    const lim = shiftMonth(end, -S.guardrails.max_range_months);
    if (start < lim) { start = lim; clamped = true; }
    return { start: iso(start), end: iso(end), label, clamped };
  }

  const hitsOf = (q, words) => { const ql = q.toLowerCase(); return words.filter(w => ql.includes(w.toLowerCase())); };
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const uniq = a => [...new Set(a)];

  function route(question, S, now, opt) {
    const force = opt && opt.force;
    const t = todayKst(now), q = question.trim();
    const ds = Object.fromEntries(S.datasets.map(d => [d.id, d]));
    const oos = S.guardrails.out_of_scope.filter(w => new RegExp(`(?<![가-힣A-Za-z])${esc(w)}`, "i").test(q));
    const scores = S.agents.map(a => {
      const hits = uniq(a.datasets.flatMap(d => hitsOf(q, ds[d].keywords))).sort();
      return [hits.reduce((s, h) => s + h.length, 0), a, hits];
    }).sort((x, y) => y[0] - x[0]);
    const plan = { question: q, today: iso(t), date_range: parseDates(q, S, t), refuse: null, flags: [], helpers: [] };
    const stop = (refuse, step, hits) => Object.assign(plan, { agent: null, tools: [], datasets: [], hits: hits || [], refuse, steps: [step] });
    if (oos.length) return stop(`'${oos.join(", ")}'은(는) ${S.guardrails.out_of_scope_reply}`, "범위 밖 질문 → 답하지 않음 (가드레일)", oos);
    let [bestN, best, hits] = scores[0];
    if (force) { const fa = scores.find(x => x[1].id === force); if (fa) { bestN = Math.max(fa[0], 1); best = fa[1]; hits = fa[2]; scores.splice(0, scores.length, fa); } }
    if (bestN === 0) {
      if (!hitsOf(q, S.guardrails.general_words).length) return stop(S.guardrails.off_topic_reply, "게임 데이터와 무관한 질문 → 답하지 않음 (가드레일)");
      best = S.agents.find(a => a.id === "kpi");
      plan.flags.push("의도 불명확 → KPI로 해석");
    }
    const agents = [best];
    if (scores.length > 1 && scores[1][0] >= 4 && scores[1][0] >= bestN * 0.7) agents.push(scores[1][1]);
    const tools = uniq(agents.flatMap(a => a.tools)), usedDs = uniq(agents.flatMap(a => a.datasets));
    const dr = plan.date_range;
    if (dr) {
      const first = usedDs.map(d => S.guardrails.data_start[d] || "2024-07-01").sort()[0];
      if (dr.end < first) return stop(`${dr.label}은(는) 데이터 수집 전이에요. 이 질문의 데이터는 ${first.slice(0, 7)}부터 있어요.`, "데이터 없는 기간 → 답하지 않음 (가드레일)", hits);
      if (dr.clamped) plan.flags.push(`기간을 최근 ${S.guardrails.max_range_months}개월로 제한`);
    }
    Object.assign(plan, {
      agent: { id: best.id, name: best.name, role: best.role },
      helpers: agents.slice(1).map(a => ({ id: a.id, name: a.name })),
      tools, hits,
      datasets: usedDs.map(d => ({ id: d, name: ds[d].name, caveats: ds[d].caveats })),
    });
    plan.steps = [
      "의도: " + best.role + (agents[1] ? " + " + agents[1].role : "") + (hits.length ? ` (키워드: ${hits.join(", ")})` : ""),
      "기간: " + (dr ? `${dr.label} (${dr.start}~${dr.end})` : "가장 최근 데이터"),
      "조회: " + tools.join(" → "),
      "주의: " + plan.datasets.slice(0, 3).map(d => d.caveats[0]).filter(Boolean).join(" / "),
      "답: " + S.answer_format.join(" → "),
    ];
    return plan;
  }

  function systemPrompt(plan, S) {
    const ds = Object.fromEntries(S.datasets.map(d => [d.id, d]));
    const L = [`당신은 ${S.persona}입니다. 사업PM의 질문에 데이터로만 답합니다.`, "", "규칙:", ...S.rules.map(r => "- " + r), "", `오늘: ${plan.today}`];
    const dr = plan.date_range;
    if (dr) L.push(`질문 기간: ${dr.label} = ${dr.start}~${dr.end}` + (dr.clamped ? " (최대 기간으로 잘림)" : ""));
    L.push("", "이번 질문에 쓰는 데이터 (시맨틱 사전):");
    for (const d of plan.datasets || []) {
      const x = ds[d.id];
      L.push(`- ${x.name}: ${Object.entries(x.columns).map(([k, v]) => `${k}=${v}`).join("; ")}. 측정: ${x.measured}. 주의: ${x.caveats.join(" / ")}`);
    }
    L.push("", "답 형식 (한국어, 전체 12줄 이내, 마크다운):",
      "**분석 결과**: 한 줄 결론 + 근거 숫자 2~3개 글머리",
      "**핵심 인사이트**: 사업PM이 할 판단 1~2줄",
      "**추가 분석 제안**: 다음에 볼 것 1~2개",
      "데이터에 답이 없으면 형식 대신 '데이터로 답할 수 없음'과 대신 볼 수 있는 것을 쓴다.");
    return L.join("\n");
  }

  function classifyPrompt(q, S) {
    const L = ["게임 '퍼스트 디센던트(TFD)' 사업PM 질문을 맡을 전문 에이전트 하나를 고르세요.", ""];
    S.agents.forEach(a => L.push(`- ${a.id}: ${a.name} · ${a.role} · 도구 ${a.tools.join(", ")}`));
    L.push(`- refuse: 데이터에 없는 지표(${S.guardrails.out_of_scope.slice(0, 8).join(", ")} 등)나 게임과 무관한 질문`, "",
      'JSON 한 줄로만 답: {"agent": "kpi|patch|market|warroom|refuse", "reason": "10자 이내"}', "", "질문: " + q);
    return L.join("\n");
  }
  const parseChoice = t => { const m = String(t || "").match(/"agent"\s*:\s*"(kpi|patch|market|warroom|refuse)"/); return m ? m[1] : null; };

  const formatOk = s => /분석 결과[\s\S]*핵심 인사이트[\s\S]*추가 분석 제안/.test(s || "") || (s || "").includes("답할 수 없");

  const api = { route, classifyPrompt, parseChoice, parseDates: (q, S, now) => parseDates(q, S, todayKst(now)), systemPrompt, formatOk };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Router = api;
})(typeof window !== "undefined" ? window : this);
