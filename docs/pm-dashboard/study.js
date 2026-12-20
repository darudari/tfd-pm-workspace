/* 스터디 전용 페이지(study.html): 다음 일정 · 로드맵 · 스터디원 로봇 카드 · 간트차트 · 활동 기록 버튼.
   데이터: study.json (구글 시트 → Apps Script → pm-meetings → meeting_notes.py가 공개용으로 복사)
          study_schedule.json (회의록에서 뽑은 일정). 둘 다 닉네임만 담는다. */
(function () {
  const box = document.getElementById('sthub');
  if (!box) return;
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
  // 개인 링크: 홈 주소?me=닉네임 (한 번 들어오면 이 브라우저가 기억). ?me=admin 은 관리자 화면, ?me= (빈 값)은 잊기
  const q = new URLSearchParams(location.search);
  if (q.has('me')) { const v = q.get('me').trim(); try { v ? localStorage.setItem('study-me', v) : localStorage.removeItem('study-me'); } catch {} }
  let ME = ''; try { ME = q.get('me') ?? localStorage.getItem('study-me') ?? ''; } catch { ME = q.get('me') || ''; }
  ME = ME.trim();
  const short = (t, n = 14) => { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

  // 작은 로봇 얼굴 (오피스 로봇과 같은 색)
  const face = (robot, mood) => {
    const c = ROBOT[robot] || '#6b7280';
    const eye = mood === 'sleep' ? '<path d="M15 25h6M27 25h6" stroke="#00F5FF" stroke-width="2.4" stroke-linecap="round"/>'
      : mood === 'happy' ? '<path d="M15 26q3-4 6 0M27 26q3-4 6 0" stroke="#00F5FF" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
      : mood === 'warn' ? '<circle cx="18" cy="25" r="3" fill="#FF5A5A"/><circle cx="30" cy="25" r="3" fill="#FF5A5A"/>'
      : '<circle cx="18" cy="25" r="3" fill="#00F5FF"/><circle cx="30" cy="25" r="3" fill="#00F5FF"/>';
    return `<svg class="strb" viewBox="0 0 48 48" aria-hidden="true"><line x1="24" y1="4" x2="24" y2="10" stroke="${c}" stroke-width="2.5"/><circle cx="24" cy="4" r="3" fill="${c}"/><rect x="5" y="10" width="38" height="32" rx="13" fill="${c}"/><rect x="10" y="16" width="28" height="18" rx="8" fill="#061125"/>${eye}</svg>`;
  };

  function memberState(m, S, today) {
    const mine = S.tasks.filter(t => t.who === m.id);
    const open = mine.filter(t => t.status !== 'done');
    const late = open.filter(t => okDate(t.due) && t.due < today);
    const absent = S.absences.some(a => a.who === m.id && a.date === today);
    const doneRecent = mine.some(t => t.status === 'done' && okDate(t.done_at) && days(t.done_at, today) <= 2);
    if (absent) return { label: '오늘 불참', mood: 'sleep', cls: 'off' };
    if (late.length) return { label: `마감 지남 ${late.length}건`, mood: 'warn', cls: 'late' };
    if (doneRecent) return { label: '방금 완료! 하이파이브', mood: 'happy', cls: 'done' };
    if (open.some(t => t.status === 'doing')) return { label: '작업 중', mood: 'on', cls: 'on' };
    if (open.length) return { label: '할 일 대기', mood: 'on', cls: '' };
    return { label: '배정된 일감 없음', mood: 'sleep', cls: 'off' };
  }

  // 로봇 말풍선: 지금 하는 일 / 방금 한 일 (규칙만, AI 없음)
  function bubble(m, S, today) {
    const mine = S.tasks.filter(t => t.who === m.id);
    if (S.absences.some(a => a.who === m.id && a.date === today)) return '오늘은 쉬어요 🌙';
    const late = mine.filter(t => t.status !== 'done' && okDate(t.due) && t.due < today);
    if (late.length) return `'${short(late[0].title)}' 마감이 지났어요 😢`;
    const recent = mine.filter(t => t.status === 'done' && okDate(t.done_at) && days(t.done_at, today) <= 2).sort((a, b) => b.done_at.localeCompare(a.done_at))[0];
    if (recent) return `'${short(recent.title)}' 완료! 🎉`;
    const doing = mine.find(t => t.status === 'doing');
    if (doing) return `'${short(doing.title)}' 하는 중…`;
    const todo = mine.filter(t => t.status !== 'done').sort((a, b) => String(a.due).localeCompare(String(b.due)))[0];
    if (todo) return `'${short(todo.title)}' 곧 시작해요`;
    return 'zzz…';
  }

  // 내 로봇이 나에게 하는 말 (개인 링크로 들어왔을 때)
  function myNotes(m, S, today, next) {
    const out = [], mine = S.tasks.filter(t => t.who === m.id && t.status !== 'done');
    mine.filter(t => okDate(t.due) && t.due < today).forEach(t => out.push({ k: 'bad', t: `'${t.title}' 마감(${md(t.due)})이 지났어요. 끝냈으면 활동 기록에서 완료를 눌러 주세요.` }));
    mine.filter(t => okDate(t.due) && t.due >= today).sort((a, b) => a.due.localeCompare(b.due)).forEach(t => {
      const d = days(today, t.due);
      out.push({ k: d <= 1 ? 'warn' : '', t: `'${t.title}' ${d === 0 ? '오늘 마감이에요!' : d === 1 ? '내일 마감이에요.' : `마감까지 ${d}일 남았어요 (${md(t.due)}).`}` });
    });
    if (next) {
      const mineAbs = S.absences.some(a => a.who === m.id && a.date === next.date);
      out.push({ k: next.date === today ? 'warn' : '', t: mineAbs ? `${md(next.date)} '${next.title}' 불참 신고 받았어요.` : `${md(next.date)}${next.time ? ' ' + next.time : ''} '${next.title}' 있어요. 못 오면 미리 불참 신고해 주세요.` });
    }
    if (!out.length) out.push({ k: '', t: '지금은 맡은 일감이 없어요. 쉬어도 돼요!' });
    return out;
  }

  function render(S, sched) {
    const today = todayIso();
    const nowHm = kst().toISOString().slice(11, 16);
    const who = id => S.members.find(m => m.id === id);
    // 일정: study.json events + 회의록 일정, 지난 것 제외
    const ev = [...(S.events || []), ...(sched || []).map(s => ({ date: s.date, time: s.time, title: s.title, where: s.who }))]
      .filter(e => okDate(e.date) && (e.date > today || (e.date === today && (!e.time || e.time >= nowHm))))
      .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    const seen = new Set(); const evs = ev.filter(e => { const k = e.date + e.time + e.title; if (seen.has(k)) return false; seen.add(k); return true; });
    const next = evs[0];
    let left = '';
    if (next) {
      const at = new Date(`${next.date}T${next.time || '00:00'}:00+09:00`), mins = Math.round((at - Date.now()) / 6e4);
      left = next.time ? (mins < 60 ? `${Math.max(mins, 0)}분 뒤` : mins < 1440 ? `${Math.floor(mins / 60)}시간 ${mins % 60}분 뒤` : `D-${days(today, next.date)}`) : (next.date === today ? '오늘' : `D-${days(today, next.date)}`);
    }
    const absNext = next ? S.absences.filter(a => a.date === next.date).map(a => who(a.who)?.nick).filter(Boolean) : [];
    const week = evs.slice(1, 5);
    const meKey = ME.toLowerCase();
    const isAdmin = meKey === 'admin' || meKey === String(S.admin?.nick || '').toLowerCase();
    const me = isAdmin ? null : S.members.find(m => m.nick.toLowerCase() === meKey || m.id.toLowerCase() === meKey) || null;
    let form = S.form_url && /^https:\/\//.test(S.form_url) ? S.form_url : '';
    if (form && me && S.form_name_entry) form += (form.includes('?') ? '&' : '?') + 'usp=pp_url&' + encodeURIComponent(S.form_name_entry) + '=' + encodeURIComponent(me.nick);
    const sheet = isAdmin && /^https:\/\/docs\.google\.com\//.test(S.admin_sheet_url || '') ? S.admin_sheet_url : '';

    const road = (S.roadmap || []).map((r, i) => `<li class="${esc(r.status)}"><i>${i + 1}</i><b>${esc(r.name)}</b><small>${esc(r.note || '')}</small></li>`).join('');

    const cards = S.members.map(m => {
      const st = memberState(m, S, today);
      const mine = S.tasks.filter(t => t.who === m.id);
      const done = mine.filter(t => t.status === 'done').length;
      const abs = S.absences.filter(a => a.who === m.id).length;
      const open = mine.filter(t => t.status !== 'done').sort((a, b) => String(a.due).localeCompare(String(b.due)));
      const nextT = open[0];
      return `<div class="stm ${st.cls}${me && me.id === m.id ? ' me' : ''}"><span class="stbub">${esc(bubble(m, S, today))}</span>${face(m.robot, st.mood)}<div class="stmi"><b>${esc(m.nick)}</b><span class="stst">${esc(st.label)}</span>
        <small>${nextT ? `다음: ${esc(nextT.title)}${okDate(nextT.due) ? ` · ${md(nextT.due)}까지` : ''}` : '다음 일감 없음'}</small>
        <em>완료 ${done}/${mine.length} · 불참 ${abs}회</em></div></div>`;
    }).join('');

    box.innerHTML = `
      <div class="sttop">
        <div class="stnext">
          <p class="stey">다음 일정</p>
          ${next ? `<h2>${esc(next.title)}</h2><p class="stwhen"><b>${md(next.date)}${next.time ? ' ' + esc(next.time) : ''}</b>${next.where ? ` · ${esc(next.where)}` : ''}<span class="stleft">${esc(left)}</span></p>
            ${absNext.length ? `<p class="stabs">불참 신고: ${absNext.map(esc).join(', ')}</p>` : ''}` : '<h2>예정된 일정이 없어요</h2>'}
          ${week.length ? `<ul class="stweek">${week.map(e => `<li><time>${md(e.date)}${e.time ? ' ' + esc(e.time) : ''}</time>${esc(e.title)}</li>`).join('')}</ul>` : ''}
        </div>
        <div class="stside">
          <div class="stadmin">${face(S.admin?.robot || 'luda', 'on')}<div><b>${esc(S.admin?.nick || '사업PM될래용')}</b><small>스터디 관리자 · 일감 배정과 알림 담당</small></div></div>
          ${form ? `<a class="stbtn" href="${esc(form)}" target="_blank" rel="noopener">활동 기록하기<small>완료 체크 · 불참 신고</small></a>`
                 : '<span class="stbtn off">활동 기록하기<small>폼 연결 준비 중</small></span>'}
        </div>
      </div>
      ${me ? `<div class="stmy">${face(me.robot, memberState(me, S, today).mood)}<div class="stmyb"><p class="stey">${esc(me.nick)}님의 로봇</p><ul>${myNotes(me, S, today, next).map(n => `<li class="${n.k}">${esc(n.t)}</li>`).join('')}</ul></div></div>` : ''}
      ${isAdmin ? `<div class="stadm"><b>관리자 화면</b><span>스터디원 개인 링크: ${S.members.map(m => `<code>?me=${esc(m.nick)}</code>`).join(' ')}</span>${sheet ? `<a href="${esc(sheet)}" target="_blank" rel="noopener">일감 관리 시트 열기 →</a>` : ''}</div>` : ''}
      <ol class="stroad" aria-label="스터디 로드맵">${road}</ol>
      <h3 class="sth3">스터디원</h3>
      <div class="stmems">${cards}</div>
      <h3 class="sth3">일감 일정표 <small>막대 = 시작~마감 · 초록 완료 · 파랑 진행 · 빨강 마감 지남</small></h3>
      <div class="stgantt">${gantt(S, today, who)}</div>
      <p class="stupd">마지막 갱신 ${esc(S.updated || '-')}</p>`;
  }

  function gantt(S, today, who) {
    const T = S.tasks.filter(t => okDate(t.due));
    if (!T.length) return '<p class="stempty">아직 배정된 일감이 없어요. 사업PM될래용에게 일감을 말하면 여기에 막대로 나타나요.</p>';
    let a = addD(today, -3), b = addD(today, 14);
    T.forEach(t => { const s = okDate(t.start) ? t.start : t.due; if (s < a) a = s; if (t.due > b) b = t.due; });
    const span = days(a, b) + 1, pct = iso => (days(a, iso) / span) * 100;
    const ticks = []; for (let i = 0; i < span; i += Math.max(1, Math.ceil(span / 10))) ticks.push(addD(a, i));
    const rows = S.members.flatMap(m => T.filter(t => t.who === m.id).sort((x, y) => String(x.start || x.due).localeCompare(String(y.start || y.due))).map(t => {
      const s = okDate(t.start) ? t.start : t.due, late = t.status !== 'done' && t.due < today;
      const cls = t.status === 'done' ? 'done' : late ? 'late' : t.status === 'doing' ? 'doing' : 'todo';
      return `<div class="stgr"><span class="stgn"><i style="background:${ROBOT[m.robot] || '#888'}"></i>${esc(m.nick)}</span><span class="stgt" title="${esc(t.title)}">${esc(t.title)}</span>
        <div class="stgl"><b class="stbar ${cls}" style="left:${pct(s)}%;width:${Math.max(((days(s, t.due) + 1) / span) * 100, 1.5)}%" title="${md(s)} ~ ${md(t.due)}"></b></div></div>`;
    }));
    return `<div class="stgr sthd"><span class="stgn"></span><span class="stgt"></span><div class="stgl">${ticks.map(d => `<time style="left:${pct(d)}%">${md(d).replace(/\(.\)/, '')}</time>`).join('')}<u style="left:${pct(today)}%"></u></div></div>${rows.join('')}`;
  }

  const get = u => fetch(u + '?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
  async function load() {
    const [S, sc] = await Promise.all([get('study.json'), get('study_schedule.json')]);
    if (!S) { box.innerHTML = '<p class="stempty">스터디 정보를 불러오지 못했어요.</p>'; return; }
    S.members = S.members || []; S.tasks = S.tasks || []; S.absences = S.absences || [];
    render(S, sc?.items || []);
  }
  load();
  setInterval(load, 10 * 60e3);
})();
