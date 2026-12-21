/**
 * 오피스 → 노션 내보내기 (study_board.gs 와 같은 Apps Script 프로젝트에 새 파일 `notion_tasks` 로 붙여 넣기)
 * 팀원은 노션에서 일하고 (상태·담당·마감 변경), 디스코드에서 회의한다. 오피스는 노션이 혼자 못 하는 것을 자동으로 한다:
 * 회의 녹음 → 회의록 → 일감 → 노션 등록, 노션 변경 → 디스코드 알림, 마감·일정 알림, 로봇·간트 현황.
 * 나중에 개발용 깃허브가 생기면 커밋·PR → 노션 일감 · 디스코드 알림도 여기에 붙인다. AI 호출 없음, 노션 API 무료 (비용 0).
 *
 * 흐름: 디스코드 회의 → 회의록(meeting_notes.gs) → 할 일은 시트 '일감' 탭 → 지민이 담당·마감 배분
 *       → 15분마다 notionSync:
 *         1) 시트 일감을 노션 업무 DB로 내보낸다 (없으면 만들고, 시트에서 바꾼 칸은 노션에 쓴다)
 *         2) 노션에서 팀원이 바꾼 칸 (업무명 · 담당자 · 마감일 · 상태) 은 시트로 가져온다 → 사이트 로봇·간트·디스코드에 반영
 *            같은 칸을 시트와 노션에서 둘 다 바꿨으면 시트(오피스)가 이긴다
 *         3) 노션에서 새로 만든 일감은 시트로 가져온다 → 지민이 오피스에서 배분
 *       회의록이 정리되면 노션 회의록 DB에도 한 장 올린다 (요약 · 정한 것 · 할 일. 채용·면접 내용은 보내지 않음)
 *
 * 스크립트 속성 (저장소에는 절대 적지 않는다)
 *   NOTION_TOKEN        노션 내부 연동 키 (팀프로젝트 워크스페이스에서 만들고 Game Business Workspace 페이지에 '연결 추가')
 *   NOTION_TASKS_DB     업무 DB ID
 *   NOTION_MEETINGS_DB  회의록 DB ID (선택. 비우면 회의록은 안 보냄)
 *   NOTION_PEOPLE_MAP   {"노션 사용자 ID": "닉네임"}  ← notionSetup 로그에 사용자 ID가 나온다. 실명은 저장소·사이트로 안 나감
 *   NOTION_SYNC         (자동) 일감 ID ↔ 노션 페이지 · 마지막으로 맞춘 값
 *
 * 처음 한 번: NOTION_TOKEN 넣고 notionSetup 실행 → 로그의 DB ID · 사용자 ID로 나머지 속성을 채우고 한 번 더 실행.
 * 끄려면 NOTION_TASKS_DB 속성을 지운다.
 */

var NOTION_API = 'https://api.notion.com/v1/';
var NOTION_VERSION = '2022-06-28';
// 업무 DB 칸 이름. 실제 DB를 읽어서 종류(제목·상태·사람·날짜)로 자동으로 찾고, 못 찾으면 이 이름을 쓴다 (notionSchema_)
var NOTION_PROP = { title: '업무명', status: '상태', who: '담당자', due: '마감일', start: '' };
// 노션 상태 → 사이트 상태 (모르는 상태는 할 일)
var NOTION_STATUS = { '제안': 'todo', '할 일': 'todo', '시작 전': 'todo', '진행 예정': 'todo', '보류': 'todo', 'Not started': 'todo',
                      '진행': 'doing', '진행 중': 'doing', '검토': 'doing', '검토 중': 'doing', 'In progress': 'doing', '완료': 'done', 'Done': 'done' };
// 사이트 상태 → 노션에 쓸 상태 이름
// 사이트 상태 → 노션 상태 이름 후보 (DB에 있는 첫 번째 이름을 쓴다)
var NOTION_NAMES = { todo: ['진행 예정', '제안', '할 일', '시작 전', 'Not started'], doing: ['진행 중', '진행', 'In progress'], done: ['완료', 'Done'] };
var NOTION_NAME = { todo: '제안', doing: '진행', done: '완료' };
var SITE_KO = { todo: '할 일', doing: '진행 중', done: '완료' };

function notionOn_() {
  var p = PropertiesService.getScriptProperties();
  return !!(p.getProperty('NOTION_TOKEN') && p.getProperty('NOTION_TASKS_DB'));
}

// ---------- 처음 한 번 ----------

function notionSetup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('NOTION_TOKEN')) throw new Error('스크립트 속성 NOTION_TOKEN 을 먼저 넣어 주세요.');
  (notionFetch_('post', 'search', { filter: { property: 'object', value: 'database' } }).results || []).forEach(function (db) {
    Logger.log('DB  ' + (db.title || []).map(function (x) { return x.plain_text; }).join('') + ' → ' + db.id);
  });
  (notionFetch_('get', 'users').results || []).filter(function (u) { return u.type === 'person'; }).forEach(function (u) {
    Logger.log('사용자  ' + u.name + ' → ' + u.id);   // 실행 로그에만. NOTION_PEOPLE_MAP 에 {"이 ID": "닉네임"} 으로 넣는다
  });
  if (!p.getProperty('NOTION_TASKS_DB')) { Logger.log('업무 DB ID를 NOTION_TASKS_DB 에 넣고 다시 실행하세요.'); return; }
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'notionSync') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('notionSync').timeBased().everyMinutes(15).create();
  var n = notionSync();
  Logger.log('맞춤 완료: 노션에 새로 만든 일감 ' + n.created + ' · 시트로 가져온 일감 ' + n.imported + ' · 상태 가져옴 ' + n.pulled);
}

// ---------- 15분마다 ----------

function notionSync() {
  var none = { created: 0, imported: 0, pulled: 0 };
  if (!notionOn_()) return none;
  var lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return none;
  var out;
  try {
    var p = PropertiesService.getScriptProperties();
    var ss = studyBook_(), d = studyRead_(ss), sh = ss.getSheetByName('일감'); studyTaskHeader_(sh);
    var db = p.getProperty('NOTION_TASKS_DB');
    var state = p.getProperty('NOTION_SYNC_DB') === db ? JSON.parse(p.getProperty('NOTION_SYNC') || '{}') : {};   // 다른 DB로 바꾸면 처음부터 맞춤
    p.setProperty('NOTION_SYNC_DB', db);
    var people = JSON.parse(p.getProperty('NOTION_PEOPLE_MAP') || '{}');
    var plan = notionPlan(d.tasks, notionPages_(), state, people, notionSchema_());
    var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
    var first = !Object.keys(state).length, told = JSON.parse(p.getProperty('STUDY_TOLD') || '{}');

    // 1) 노션에서 바뀐 상태 → 시트
    plan.pulls.forEach(function (x) { notionPullRow_(sh, x, today); });
    // 2) 노션에서 새로 만든 일감 → 시트 (지민이 배분)
    plan.imports.forEach(function (x) {
      sh.appendRow([x.id, x.nick, x.title, x.start, x.due, SITE_KO[x.status]]);
      if (first) told[x.id] = 1;   // 처음 맞출 때 이미 있던 노션 일감은 한꺼번에 알리지 않는다
    });
    // 3) 시트 → 노션 (만들기 · 맞추기)
    plan.creates.forEach(function (x) { x.snap.page = notionFetch_('post', 'pages', { parent: { database_id: p.getProperty('NOTION_TASKS_DB') }, properties: x.props }).id; state[x.id] = x.snap; });
    plan.patches.forEach(function (x) { notionFetch_('patch', 'pages/' + x.page, { properties: x.props }); });
    Object.keys(plan.state).forEach(function (k) { state[k] = plan.state[k]; });
    p.setProperty('NOTION_SYNC', JSON.stringify(state));
    if (first) p.setProperty('STUDY_TOLD', JSON.stringify(told));
    out = { created: plan.creates.length, imported: plan.imports.length, pulled: plan.pulls.length };
  } finally { lock.releaseLock(); }
  if (out.imported || out.pulled) studyOnChange();   // 사이트 · 폼 · 새 배정 알림 (시트를 고쳤을 때와 같은 흐름)
  return out;
}

// 업무 DB의 칸을 종류로 찾는다: 제목 · 상태(status 또는 이름에 '상태'가 든 select) · 사람 · 날짜(시작/마감 또는 기간 하나)
function notionSchema_() {
  var db = notionFetch_('get', 'databases/' + PropertiesService.getScriptProperties().getProperty('NOTION_TASKS_DB'));
  return notionCfg(db.properties || {});
}

function notionPages_() {
  var db = PropertiesService.getScriptProperties().getProperty('NOTION_TASKS_DB'), pages = [], cursor;
  do {
    var r = notionFetch_('post', 'databases/' + db + '/query', cursor ? { start_cursor: cursor, page_size: 100 } : { page_size: 100 });
    pages = pages.concat(r.results || []);
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor);
  return pages;
}

// 노션에서 바뀐 칸을 시트 줄에 적는다. 상태는 폼으로 기록했을 때와 같은 칸 · 같은 디스코드 알림
function notionPullRow_(sh, x, today) {
  var rows = sh.getDataRange().getValues(), f = x.fields;
  for (var i = 1; i < rows.length; i++) {
    if (s_(rows[i][0]) !== x.id) continue;
    var row = i + 1;
    if ('nick' in f) sh.getRange(row, 2).setValue(f.nick);
    if ('title' in f) sh.getRange(row, 3).setValue(f.title);
    if ('start' in f) sh.getRange(row, 4).setValue(f.start);
    if ('due' in f) sh.getRange(row, 5).setValue(f.due);
    var nick = ('nick' in f ? f.nick : s_(rows[i][1])) || '(담당 없음)', title = 'title' in f ? f.title : s_(rows[i][2]);
    if (f.st === 'done') {
      var began = studyIso_(rows[i][7]) || studyIso_(rows[i][3]) || today;
      sh.getRange(row, 6, 1, 4).setValues([['완료', today, began, studyTook(began, today)]]);
      notify_('schedule', '✅ **' + nick + '**님이 \'' + title + '\' 일감을 완료했어요! 🎉');
    } else if (f.st === 'doing') {
      sh.getRange(row, 6).setValue('진행 중');
      if (!studyIso_(rows[i][7])) sh.getRange(row, 8).setValue(today);
      notify_('schedule', '🛠️ **' + nick + '**님이 \'' + title + '\' 일감을 시작했어요.');
    } else if (f.st === 'todo') {
      sh.getRange(row, 6).setValue('할 일');
    }
    if ('due' in f && f.due && !f.st) notify_('schedule', '📆 \'' + title + '\' 마감이 ' + f.due + '(으)로 바뀌었어요. (' + nick + ')');
    return;
  }
}

// ---------- 회의록 → 노션 (meeting_notes.gs 의 processFile_ 가 부른다) ----------

function notionMeeting_(date, p, link) {
  var props = PropertiesService.getScriptProperties(), db = props.getProperty('NOTION_MEETINGS_DB');
  if (!props.getProperty('NOTION_TOKEN') || !db) return;
  var schema = notionFetch_('get', 'databases/' + db).properties || {};
  var titleKey = Object.keys(schema).filter(function (k) { return schema[k].type === 'title'; })[0];
  var dateKey = Object.keys(schema).filter(function (k) { return schema[k].type === 'date'; })[0];
  var page = { parent: { database_id: db }, properties: {}, children: notionMeetingBlocks(p, link) };
  page.properties[titleKey] = { title: [{ text: { content: date + ' ' + (p.title || '회의') } }] };
  if (dateKey) page.properties[dateKey] = { date: { start: date } };
  // 문서 DB에 '종류' 같은 선택 칸이 있으면 회의록 옵션을 고른다 (예: 회의록 · Meeting)
  Object.keys(schema).some(function (k) {
    var sel = schema[k].type === 'select' && (schema[k].select.options || []).filter(function (o) { return /회의|meeting/i.test(o.name); })[0];
    if (sel) page.properties[k] = { select: { name: sel.name } };
    return !!sel;
  });
  notionFetch_('post', 'pages', page);
}

function notionFetch_(method, path, body) {
  var r = UrlFetchApp.fetch(NOTION_API + path, {
    method: method, muteHttpExceptions: true, contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + prop_('NOTION_TOKEN'), 'Notion-Version': NOTION_VERSION },
    payload: body ? JSON.stringify(body) : undefined
  });
  if (r.getResponseCode() >= 300) throw new Error('노션 ' + path + ' 실패: HTTP ' + r.getResponseCode());
  return JSON.parse(r.getContentText());
}

// ========== 순수 함수 ==========

// 시트 일감 · 노션 페이지 · 지난번 맞춘 값 → 할 일 목록
//   칸마다 (업무명 · 담당 · 시작 · 마감 · 상태) 지난번 맞춘 값과 비교해서, 노션에서만 바뀌었으면 시트로 가져오고
//   시트에서 바뀌었으면 (또는 둘 다 바뀌었으면) 시트 값을 노션에 쓴다 → 오피스가 최종 판단
//   creates: 노션에 새로 만들 일감  patches: 노션에서 고칠 칸  pulls: 노션에서 바뀐 칸을 시트로
//   imports: 노션에서만 있는 일감을 시트로  state: 새로 기억할 {일감 ID: {page, title, nick, start, due, st}}
var NOTION_FIELDS = ['title', 'nick', 'start', 'due', 'st'];
function notionPlan(tasks, pages, state, people, cfg) {
  cfg = cfg || { prop: NOTION_PROP, names: NOTION_NAME };
  var K = cfg.prop, NAME = cfg.names;
  var s = function (x) { return x == null ? '' : String(x).trim(); };
  var iso = function (x) { x = s(x).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : ''; };
  var text = function (p) { return p ? (p[p.type] || []).map(function (x) { return x.plain_text; }).join('') : ''; };
  people = people || {}; state = state || {};
  var userOf = {}; Object.keys(people).forEach(function (id) { userOf[people[id]] = id; });   // 닉네임 → 노션 사용자 ID
  var byPage = {}, mine = {}, out = { creates: [], patches: [], pulls: [], imports: [], state: {} };
  (pages || []).forEach(function (pg) { if (pg && !pg.archived && !pg.in_trash) byPage[pg.id] = pg; });
  Object.keys(state).forEach(function (k) { mine[state[k].page] = 1; });

  // 노션 한 줄 읽기. 담당자가 있는데 표에 없는 사람이면 nick = null (모름: 시트 값을 건드리지 않고, 노션 담당자도 지우지 않음)
  var read = function (pg) {
    var P = pg.properties || {}, st = P[K.status] || {}, dt = (P[K.due] || {}).date || {}, sd = K.start ? ((P[K.start] || {}).date || {}) : null;
    var ids = ((P[K.who] || {}).people || []).map(function (u) { return u.id; });
    var nick = ''; ids.some(function (u) { if (people[u]) { nick = people[u]; return true; } return false; });
    if (!nick && ids.length) nick = null;
    var start = sd ? iso(sd.start) : (dt.end ? iso(dt.start) : ''), due = sd ? (iso(dt.start) || iso(dt.end)) : (iso(dt.end) || iso(dt.start));
    if (start && (!due || start >= due)) start = '';   // 시트와 같은 모양: 시작은 마감보다 앞일 때만
    return { title: s(text(P[K.title])), nick: nick, start: start, due: due,
             st: NOTION_STATUS[s((st.status || st.select || {}).name)] || 'todo', stType: st.type || 'status' };
  };
  // 시트 한 줄을 노션과 같은 모양으로 (시작은 마감보다 앞일 때만 기간으로)
  var sheet = function (t) {
    var due = iso(t.due), start = iso(t.start);
    return { title: s(t.title), nick: s(t.nick), start: start && due && start < due ? start : '', due: due, st: t.status || 'todo' };
  };
  var props = function (v, stType, keys) {
    var P = {};
    if (keys.title) P[K.title] = { title: [{ text: { content: v.title } }] };
    if (keys.nick && K.who) P[K.who] = { people: userOf[v.nick] ? [{ id: userOf[v.nick] }] : [] };
    if ((keys.due || keys.start) && K.due) {
      if (K.start) {   // 시작일 · 마감일 칸이 따로 있는 DB (간트 차트)
        P[K.start] = { date: v.start || v.due ? { start: v.start || v.due } : null };
        P[K.due] = { date: v.due ? { start: v.due } : null };
      } else P[K.due] = { date: v.due ? (v.start ? { start: v.start, end: v.due } : { start: v.due }) : null };
    }
    if (keys.st && K.status) { var n = { name: NAME[v.st] }; P[K.status] = stType === 'select' ? { select: n } : { status: n }; }
    return P;
  };
  var snap = function (page, v) { return { page: page, title: v.title, nick: v.nick, start: v.start, due: v.due, st: v.st }; };
  var all = { title: 1, nick: 1, start: 1, due: 1, st: 1 };

  (tasks || []).forEach(function (t) {
    var last = state[t.id], v = sheet(t);
    if (!last) { out.creates.push({ id: t.id, snap: snap('', v), props: props(v, cfg.stType || 'status', all) }); return; }
    var pg = byPage[last.page];
    if (!pg) return;   // 노션에서 지웠으면 다시 만들지 않는다
    var n = read(pg), merged = {}, pulled = {}, push = {}, any = false, dirty = false;
    NOTION_FIELDS.forEach(function (f) {
      var lv = last[f] == null ? v[f] : last[f], nv = n[f] === null ? lv : n[f];
      if (f === 'nick' && nv === '' && lv && !userOf[lv]) nv = lv;   // 노션에 이을 사용자가 없는 닉네임 → 노션의 빈 담당은 '모름'
      if (nv !== lv && v[f] === lv) { merged[f] = nv; pulled[f] = nv; any = true; }   // 노션에서만 바뀜 → 시트로
      else merged[f] = v[f];
      if (merged[f] !== nv) { push[f] = 1; dirty = true; }
    });
    if (any) out.pulls.push({ id: t.id, fields: pulled });
    if (dirty) out.patches.push({ page: last.page, props: props(merged, n.stType, push) });
    out.state[t.id] = snap(last.page, merged);
  });

  // 노션에만 있는 일감 → 시트로 (담당이 비었으면 지민이 오피스에서 배분)
  Object.keys(byPage).forEach(function (id) {
    if (mine[id]) return;
    var n = read(byPage[id]); if (!n.title) return;
    var tid = 'n' + id.replace(/-/g, '').slice(-8), v = { title: n.title, nick: n.nick || '', start: n.start, due: n.due, st: n.st };
    out.imports.push({ id: tid, title: v.title, nick: v.nick, start: v.start, due: v.due, status: v.st });
    out.state[tid] = snap(id, v);
  });
  return out;
}

function notionCfg(schema) {
  var keys = Object.keys(schema || {}), of = function (type) { return keys.filter(function (k) { return schema[k].type === type; }); };
  var pick = function (list, re) { return list.filter(function (k) { return re.test(k); })[0]; };
  var title = of('title')[0] || NOTION_PROP.title;
  var status = of('status')[0] || pick(of('select'), /상태|status/i) || '';
  var who = pick(of('people'), /담당|assignee|owner/i) || of('people')[0] || '';
  var dates = of('date'), start = '', due = '';
  if (dates.length > 1) { start = pick(dates, /시작|start/i) || ''; due = pick(dates, /마감|종료|끝|due|end/i) || dates.filter(function (k) { return k !== start; })[0]; }
  else due = dates[0] || '';
  if (!start || start === due) start = '';
  var opts = status ? ((schema[status][schema[status].type] || {}).options || []).map(function (o) { return o.name; }) : [];
  var names = {};
  Object.keys(NOTION_NAMES).forEach(function (k) {
    names[k] = NOTION_NAMES[k].filter(function (n) { return opts.indexOf(n) >= 0; })[0] || NOTION_NAME[k];
  });
  return { prop: { title: title, status: status, who: who, due: due, start: start }, names: names, stType: status ? schema[status].type : 'status' };
}

// 회의 정리 → 노션 블록 (요약 · 정한 것 · 할 일 · 링크). 회사·면접 질문 칸(p.company · p.question)은 넣지 않는다
function notionMeetingBlocks(p, link) {
  var rt = function (t) { return [{ type: 'text', text: { content: String(t).slice(0, 1900) } }]; };
  var h = function (t) { return { object: 'block', type: 'heading_2', heading_2: { rich_text: rt(t) } }; };
  var li = function (t) { return { object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: rt(t) } }; };
  var out = [h('요약')].concat((p.summary || []).map(li));
  if ((p.decisions || []).length) out = out.concat([h('정한 것')], p.decisions.map(li));
  if ((p.todos || []).length) out = out.concat([h('할 일')], p.todos.map(function (t) {
    return li((t.who ? t.who + ' · ' : '') + t.what + (t.due ? ' (~' + t.due + ')' : ''));
  }));
  if (link) out.push({ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: '회의록 원문', link: { url: link } } }] } });
  return out.slice(0, 100);
}

if (typeof module !== 'undefined') {
  module.exports = { notionPlan: notionPlan, notionMeetingBlocks: notionMeetingBlocks, notionCfg: notionCfg };
}
