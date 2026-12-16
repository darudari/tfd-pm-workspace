// 홈(오피스): 왼쪽 아이콘 메뉴, 가운데 기존 홈 화면, 오른쪽 PM될래요 수집 상태 · 지금 하는 일 · 카드 3개
const $ = id => document.getElementById(id);
const view = $('view-office');
if (view) {
  // ---------- 화면 전환 (다른 탭 라우터들보다 늦게 돌아 다른 화면을 숨김)
  const route = () => {
    const on = location.hash === '#office';
    view.hidden = !on;
    const back = $('ofback'); if (back) back.hidden = on;
    if (on) {
      document.querySelectorAll('main > section').forEach(s => { if (s !== view) s.hidden = true; });
      document.querySelector('.app')?.classList.add('nochat');
    }
  };
  addEventListener('hashchange', () => setTimeout(route, 30));
  setTimeout(route, 30);

  // ---------- 데이터
  const J = id => { try { return JSON.parse($(id)?.textContent || '{}'); } catch { return {}; } };
  const D = J('dash-data'), B = J('biz-data');
  const n = v => Number(v).toLocaleString('ko-KR');
  const md = s => { const [, m, d] = String(s).slice(0, 10).split('-'); return `${+m}/${+d}`; };
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const kday = off => new Date(Date.now() + off * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
  const today = kday(0), tmr = kday(1);
  const nodes = D.pipeline?.nodes || [];
  const STAT = { stale: '늦어지고 있어요', failed: '끊겼어요', off: '꺼져 있어요' };
  const issues = nodes.filter(x => x.status && x.status !== 'ok' && x.status !== 'off');
  (D.last_run?.errors || []).forEach(e => issues.push({ label: '마지막 수집', status: 'failed', note: String(e) }));
  // 데이터가 하루 넘게 안 바뀌면 그것도 문제
  const builtAt = D.pipeline?.checked_at_kst || D.built;
  const hrs = builtAt ? (Date.now() - new Date(builtAt.replace(' ', 'T') + '+09:00')) / 36e5 : 0;
  if (hrs > 30) issues.unshift({ label: '대시보드 갱신', status: 'stale', note: `${Math.floor(hrs)}시간째 새 데이터가 없어요`, fix: 'GitHub Actions의 daily-collect 실행 기록 확인' });

  const up = (D.updates || []).at(-1);
  const cal = (B.warroom?.calendar || []).filter(c => c.date >= today).sort((a, b) => a.date.localeCompare(b.date));

  // ---------- 오른쪽 스레드: PM될래요 수집 상태 · 지금 하는 일
  const sb = $('ofst');
  if (sb) { sb.textContent = issues.length ? `확인 필요 ${issues.length}` : '모두 정상'; sb.classList.toggle('warn', !!issues.length); }
  const need = $('ofneedb');
  if (need) need.innerHTML = issues.length
    ? `<p>자동 수집에 문제가 ${issues.length}개 있어요.</p><ul class="ofneed-list">${issues.map(x => `<li><b>${esc(x.label)}</b>: ${esc(STAT[x.status] || '이상')}${x.fix ? ` · ${esc(x.fix)}` : ''}</li>`).join('')}</ul><p><a href="#ops">AI 운영 센터에서 자세히 보기 →</a></p>`
    : `<p>자동 수집 ${nodes.length}개 모두 정상이에요.</p>${builtAt ? `<p class="ofmut">${md(builtAt)} ${builtAt.slice(11, 16)} 확인</p>` : ''}`;
  const steps = $('ofsteps');
  if (steps) {
    const nx = cal.find(c => c.kind === 'patch');
    steps.innerHTML = [
      ['done', '자동 수집 확인', issues.length ? `문제 ${issues.length}개 발견` : `${nodes.length}개 모두 정상`],
      ['done', '오늘 현황 정리', '동접 · 리뷰 · 라이브 방송'],
      ['now', nx ? '다음 패치 지켜보기' : '업데이트 반응 지켜보기', nx ? `${nx.name.replace(/ \(KST\)/, '')} · ${md(nx.date)}` : (up ? `${up[0]} 이후 리뷰` : '')],
      ['', '주간 리포트', '매주 월요일 아침'],
    ].map(([c, b, s]) => `<li class="${c}"><b>${b}</b><small>${esc(s)}</small>${c === 'now' ? '<span class="ofpb"><i></i></span>' : ''}</li>`).join('');
  }

  // ---------- 홈 카드
  const lv = D.live?.lives?.length || 0;
  const dayWord = d => d === today ? '오늘' : d === tmr ? '내일' : md(d);
  // 오른쪽 지금 하는 일 아래 카드 3개 (문구는 docs/UI_COPY_GUIDE.md): 보기 전용
  // 실시간 방송은 유튜브, 주간 리포트는 디스코드 로고
  const LOGO = {
    yt: '<svg viewBox="0 0 28 20" width="30" height="22" aria-label="유튜브"><rect width="28" height="20" rx="6" fill="#ff0033"/><path d="M11 6v8l7-4z" fill="#fff"/></svg>',
    dc: '<svg viewBox="0 0 28 28" width="30" height="30" aria-label="디스코드"><rect width="28" height="28" rx="8" fill="#5865f2"/><path d="M8 9.5c3.8-2 8.2-2 12 0 1.3 2.5 2 5.2 2 8-1.5 1.2-3 2-4.6 2.4l-1-1.6c-2.2.6-4.6.6-6.8 0l-1 1.6C7 19.5 5.5 18.7 4 17.5c0-2.8.7-5.5 2-8z" fill="#fff"/><circle cx="11" cy="14.5" r="1.7" fill="#5865f2"/><circle cx="17" cy="14.5" r="1.7" fill="#5865f2"/></svg>' };
  const sentOk = /보냄/.test(B.ops?.last?.slack || '');
  const HOME = [
    { r: 'overview', emo: '⏰', name: '일정', sum: cal[0] ? `${dayWord(cal[0].date)} ${cal.filter(c => c.date === cal[0].date).map(c => c.name.replace(/ \(KST\)/, '')).join(' · ')}` : '—' },
    { r: 'stream', logo: 'yt', name: '실시간 방송', sum: lv ? `라이브 ${lv}개 진행 중` : '라이브 없음' },
    { r: 'biz', logo: 'dc', name: '주간 리포트', sum: B.ops?.last ? (sentOk ? '✓ 전송완료' : '🔴 발송 실패') : '—' },
  ];
  // 맨 왼쪽 아이콘 메뉴: 각 화면으로 이동
  const SV = p => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const MENU = [
    { h: 'office', ic: SV('<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'), name: '홈', on: 1 },
    { h: 'biz', ic: SV('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'), name: '사업 KPI' },
    { h: 'overview', ic: SV('<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>'), name: '업데이트 분석' },
    { h: 'stream', ic: SV('<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor"/>'), name: '유튜브 반응' },
    { h: 'games', ic: SV('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3"/>'), name: '경쟁작 분석' },
  ];
  const mbox = $('ofmenu');
  if (mbox) mbox.innerHTML = MENU.map(m => `<a class="ofrl-i${m.on ? ' on' : ''}" href="#${m.h}"${m.on ? ' aria-current="page"' : ''}><span class="ofi">${m.ic}</span><b>${m.name}</b></a>`).join('');
  const rbox = $('ofrooms');
  if (rbox) rbox.innerHTML = HOME.map(h => `<div class="ofroom big"><span class="ofemo">${h.logo ? LOGO[h.logo] : h.emo}</span><div><b>${h.name}</b><small>${esc(h.sum)}</small></div></div>`).join('');
}
