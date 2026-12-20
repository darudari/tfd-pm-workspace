/* Workspace(#me) 스터디 탭 + 오피스 로봇이 쓰는 스터디 데이터.
   데이터: study.json (구글 시트 → Apps Script → pm-meetings → meeting_notes.py가 공개용으로 복사)
          study_schedule.json (회의록에서 뽑은 일정). 둘 다 닉네임만 담는다. AI 호출 없음, 비용 0.
   오피스(meoffice.js)는 'study:data' 이벤트로 같은 데이터를 받아 로봇 상태(작업·잠·충전)와 패널을 바꾼다.
   개인 링크: 주소?study=닉네임#me (이 브라우저가 기억) · ?study=admin 은 관리자 · ?study= (빈 값)은 잊기 */
(function () {
  const ROBOT = { luda: '#105BFF', mint: '#13DDB1', pudding: '#FFBC00', popo: '#974DFF', mochi: '#FF6B8B', coco: '#FF7A32' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kst = (d = new Date()) => new Date(d.getTime() + 9 * 36e5);
  const todayIso = () => kst().toISOString().slice(0, 10);
  const D = iso => new Date(iso + 'T00:00:00Z');
  const days = (a, b) => Math.round((D(b) - D(a)) / 864e5);
  const addD = (iso, n) => new Date(D(iso).getTime() + n * 864e5).toISOString().slice(0, 10);
  const WK = ['일', '월', '화', '수', '목', '금', '토'];
  const md = iso => { const d = D(iso); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WK[d.getUTCDay()]})`; };
  const okDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const short = (t, n = 14) => { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

  const q = new URLSearchParams(location.search);
  if (q.has('study')) { const v = q.get('study').trim(); try { v ? localStorage.setItem('study-me', v) : localStorage.removeItem('study-me'); } catch {} }
  let ME = ''; try { ME = q.get('study') ?? localStorage.getItem('study-me') ?? ''; } catch { ME = q.get('study') || ''; }
  ME = ME.trim().toLowerCase();

  // ---------- 규칙 (AI 없음)
  const mine = (S, m) => S.tasks.filter(t => t.who === m.id);
  const absentOn = (S, m, d) => S.absences.some(a => a.who === m.id && a.date === d);
  // 로봇이 오피스에서 할 행동: work(자리에서 일감) · late(마감 지남, 일하며 경고) · off(오늘 불참, 충전대) · sleep(할 일 없음, zzz) · done(방금 완료)
  function status(m, S, today) {
    const all = mine(S, m), open = all.filter(t => t.status !== 'done');
    const late = open.filter(t => okDate(t.due) && t.due < today);
    if (absentOn(S, m, today)) return { k: 'off', label: '오늘 불참' };
    if (late.length) return { k: 'late', label: `마감 지남 ${late.length}건`, task: late[0] };
    const doing = open.find(t => t.status === 'doing');
    if (doing) return { k: 'work', label: '작업 중', task: doing };
    const recent = all.filter(t => t.status === 'done' && okDate(t.done_at) && days(t.done_at, today) <= 1).sort((a, b) => b.done_at.localeCompare(a.done_at))[0];
    if (recent) return { k: 'done', label: '방금 완료', task: recent };
    const todo = open.sort((a, b) => String(a.due).localeCompare(String(b.due)))[0];
    if (todo) return { k: 'todo', label: '할 일 대기', task: todo };
    return { k: 'sleep', label: '할 일 없음' };
  }
  function bubble(m, S, today) {
    const s = status(m, S, today), t = s.task && short(s.task.title);
    return { off: '오늘은 쉬어요', late: `'${t}' 마감이 지났어요`, work: `'${t}' 하는 중…`, done: `'${t}' 완료!`, todo: `'${t}' 곧 시작해요`, sleep: 'zzz…' }[s.k];
  }
  // 그 멤버 로봇이 본인에게 하는 말
  function notes(m, S, today, next) {
    const out = [], open = mine(S, m).filter(t => t.status !== 'done');
    open.filter(t => okDate(t.due) && t.due < today).forEach(t => out.push({ k: 'bad', t: `'${t.title}' 마감(${md(t.due)})이 지났어요. 끝냈으면 활동 기록에서 완료를 눌러 주세요.` }));
    open.filter(t => okDate(t.due) && t.due >= today).sort((a, b) => a.due.localeCompare(b.due)).forEach(t => {
      const d = days(today, t.due);
      out.push({ k: d <= 1 ? 'warn' : '', t: `'${t.title}' ${d === 0 ? '오늘 마감이에요!' : d === 1 ? '내일 마감이에요.' : `마감까지 ${d}일 남았어요 (${md(t.due)}).`}` });
    });
    if (next) out.push({ k: next.date === today ? 'warn' : '', t: absentOn(S, m, next.date) ? `${md(next.date)} '${next.title}' 불참 신고 받았어요.` : `${md(next.date)}${next.time ? ' ' + next.time : ''} '${next.title}' 있어요. 못 오면 미리 불참 신고해 주세요.` });
    if (!out.length) out.push({ k: '', t: '지금은 맡은 일감이 없어요. 쉬어도 돼요!' });
    return out;
  }
  function events(S, sched, today) {
    const nowHm = kst().toISOString().slice(11, 16), seen = new Set();
    return [...(S.events || []), ...(sched || []).map(s => ({ date: s.date, time: s.time, title: s.title, where: s.who }))]
      .filter(e => okDate(e.date) && (e.date > today || (e.date === today && (!e.time || e.time >= nowHm))))
      .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))
      .filter(e => { const k = e.date + e.time + e.title; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  function left(e, today) {
    if (!e) return '';
    if (!e.time) return e.date === today ? '오늘' : `D-${days(today, e.date)}`;
    const mins = Math.round((new Date(`${e.date}T${e.time}:00+09:00`) - Date.now()) / 6e4);
    return mins < 60 ? `${Math.max(mins, 0)}분 뒤` : mins < 1440 ? `${Math.floor(mins / 60)}시간 ${mins % 60}분 뒤` : `D-${days(today, e.date)}`;
  }

  // ---------- 스터디 탭 그리기 (Workspace 카드 디자인)
  function gantt(S, today) {
    const T = S.tasks.filter(t => okDate(t.due));
    if (!T.length) return '<p class="meempty">아직 배정된 일감이 없어요. 시트 \'일감\' 탭에 적으면 여기에 막대로 나타나요.</p>';
    let a = addD(today, -3), b = addD(today, 14);
    T.forEach(t => { const s = okDate(t.start) ? t.start : t.due; if (s < a) a = s; if (t.due > b) b = t.due; });
    const span = days(a, b) + 1, pct = iso => (days(a, iso) / span) * 100;
    const ticks = []; for (let i = 0; i < span; i += Math.max(1, Math.ceil(span / 10))) ticks.push(addD(a, i));
    const rows = S.members.flatMap(m => T.filter(t => t.who === m.id).sort((x, y) => String(x.start || x.due).localeCompare(String(y.start || y.due))).map(t => {
      const s = okDate(t.start) ? t.start : t.due, late = t.status !== 'done' && t.due < today;
      const cls = t.status === 'done' ? 'done' : late ? 'late' : t.status === 'doing' ? 'doing' : 'todo';
      return `<div class="msgr"><span class="msgn"><i style="background:${ROBOT[m.robot] || '#888'}"></i>${esc(m.nick)}</span><span class="msgt" title="${esc(t.title)}">${esc(t.title)}</span>
        <div class="msgl"><b class="msbar ${cls}" style="left:${pct(s)}%;width:${Math.max(((days(s, t.due) + 1) / span) * 100, 1.5)}%" title="${md(s)} ~ ${md(t.due)}"></b><u style="left:${pct(today)}%"></u></div></div>`;
    }));
    return `<div class="msgr mshd"><span class="msgn"></span><span class="msgt"></span><div class="msgl">${ticks.map(d => `<time style="left:${pct(d)}%">${md(d).replace(/\(.\)/, '')}</time>`).join('')}</div></div>${rows.join('')}`;
  }
  function draw(st) {
    const el = document.getElementById('mestudy'); if (!el) return;
    if (!st) { el.innerHTML = '<p class="meempty">스터디 정보를 불러오지 못했어요.</p>'; return; }
    const { S, today, evs, next, me, isAdmin } = st;
    const who = id => S.members.find(m => m.id === id);
    const absNext = next ? S.absences.filter(a => a.date === next.date).map(a => who(a.who)?.nick).filter(Boolean) : [];
    const form = st.form, sheet = isAdmin && /^https:\/\/docs\.google\.com\//.test(S.admin_sheet_url || '') ? S.admin_sheet_url : '';
    el.innerHTML = `
     <div class="megrid g2 mstop">
      <section class="mecard msnext"><div class="mech"><h3>다음 일정</h3><small>${esc(left(next, today))}</small></div>
       ${next ? `<p class="msev"><b>${esc(next.title)}</b><span>${md(next.date)}${next.time ? ' ' + esc(next.time) : ''}${next.where ? ' · ' + esc(next.where) : ''}</span></p>
         ${absNext.length ? `<p class="msabs">불참 신고: ${absNext.map(esc).join(', ')}</p>` : ''}` : '<p class="meempty">예정된 일정이 없어요.</p>'}
       ${evs.length > 1 ? `<ul class="msweek">${evs.slice(1, 5).map(e => `<li><time>${md(e.date)}${e.time ? ' ' + esc(e.time) : ''}</time>${esc(e.title)}</li>`).join('')}</ul>` : ''}
      </section>
      <section class="mecard"><div class="mech"><h3>${me ? esc(me.nick) + '님 할 일' : isAdmin ? '관리자' : '활동 기록'}</h3><small>완료 체크 · 불참 신고는 폼으로</small></div>
       ${me ? `<ul class="msnotes">${notes(me, S, today, next).map(n => `<li class="${n.k}">${esc(n.t)}</li>`).join('')}</ul>` : ''}
       ${isAdmin ? `<p class="msadm">개인 링크: ${S.members.map(m => `<code>?study=${esc(m.nick)}#me</code>`).join(' ')}</p>${sheet ? `<a class="mest" href="${esc(sheet)}" target="_blank" rel="noopener">일감 관리 시트 열기 ›</a>` : ''}` : ''}
       ${form ? `<a class="msbtn" href="${esc(form)}" target="_blank" rel="noopener">활동 기록하기</a>` : '<span class="msbtn off">활동 기록 폼 준비 중</span>'}
      </section>
     </div>
     <section class="mecard"><div class="mech"><h3>로드맵</h3></div>
      <ol class="msroad">${(S.roadmap || []).map((r, i) => `<li class="${esc(r.status)}"><i>${i + 1}</i><b>${esc(r.name)}</b><small>${esc(r.note || '')}</small></li>`).join('')}</ol>
     </section>
     <section class="mecard"><div class="mech"><h3>스터디원</h3><small>오피스의 같은 색 로봇이 이 상태대로 움직여요</small></div>
      <div class="msmems">${S.members.map(m => { const s = status(m, S, today), all = mine(S, m);
        return `<div class="msm ${s.k}${me && me.id === m.id ? ' me' : ''}"><span class="msdot" style="background:${ROBOT[m.robot] || '#888'}"></span><b>${esc(m.nick)}</b><span class="msst">${esc(s.label)}</span>
          <p>${esc(bubble(m, S, today))}</p><em>완료 ${all.filter(t => t.status === 'done').length}/${all.length} · 불참 ${S.absences.filter(a => a.who === m.id).length}회</em></div>`; }).join('')}</div>
     </section>
     <section class="mecard"><div class="mech"><h3>일감 일정표</h3><small>막대 = 시작~마감 · 초록 완료 · 파랑 진행 · 빨강 마감 지남</small></div>
      <div class="msgantt scroll">${gantt(S, today)}</div>
     </section>
     <p class="msupd">마지막 갱신 ${esc(S.updated || '-')} · 출처: 스터디 관리 시트</p>`;
  }

  const get = u => fetch(u + '?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
  async function load() {
    const [S, sc] = await Promise.all([get('study.json'), get('study_schedule.json')]);
    if (!S) { window.__study = null; draw(null); return; }
    S.members = S.members || []; S.tasks = S.tasks || []; S.absences = S.absences || [];
    const today = todayIso(), evs = events(S, sc?.items || [], today), next = evs[0];
    const isAdmin = ME === 'admin' || (ME && ME === String(S.admin?.nick || '').toLowerCase());
    const me = isAdmin || !ME ? null : S.members.find(m => m.nick.toLowerCase() === ME || m.id.toLowerCase() === ME) || null;
    let form = /^https:\/\//.test(S.form_url || '') ? S.form_url : '';
    if (form && me && S.form_name_entry) form += (form.includes('?') ? '&' : '?') + 'usp=pp_url&' + encodeURIComponent(S.form_name_entry) + '=' + encodeURIComponent(me.nick);
    const st = { S, today, evs, next, me, isAdmin, form, left: () => left(next, today), md, status: m => status(m, S, today), bubble: m => bubble(m, S, today), notes: m => notes(m, S, today, next) };
    window.__study = st; draw(st);
    window.dispatchEvent(new CustomEvent('study:data', { detail: st }));
  }
  window.addEventListener('me:tab', e => { if (e.detail === 'study' && window.__study) draw(window.__study); });
  load();
  setInterval(load, 10 * 60e3);
})();
