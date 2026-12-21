/**
 * 오피스 → 노션 내보내기 (study_board.gs 와 같은 Apps Script 프로젝트에 새 파일 `notion_tasks` 로 붙여 넣기)
 * 컨트롤 타워는 오피스(`스터디 관리` 시트 + 사이트)다. 노션은 받아서 보여 주는 쪽. AI 호출 없음, 노션 API 무료 (비용 0).
 *
 * 흐름: 디스코드 회의 → 회의록(meeting_notes.gs) → 할 일은 시트 '일감' 탭 → 지민이 담당·마감 배분
 *       → 15분마다 notionSync:
 *         1) 시트 일감을 노션 업무 DB로 내보낸다 (없으면 만들고, 업무명·담당자·마감일·상태는 시트 기준으로 맞춤)
 *         2) 노션에서 팀원이 상태만 바꿨으면 (진행·완료) 시트로 가져온다 → 사이트 로봇·간트·디스코드에 반영
 *            시트와 노션이 둘 다 바뀌었으면 시트(오피스)가 이긴다
 *         3) 노션에서 새로 만든 일감은 시트로 가져온다 → 지민이 오피스에서 배분
 *       회의록이 정리되면 노션 회의록 DB에도 한 장 올린다 (요약 · 정한 것 · 할 일. 채용·면접 내용은 보내지 않음)
 *
 * 스크립트 속성 (저장소에는 절대 적지 않는다)
 *   NOTION_TOKEN        노션 내부 연동 키 (팀프로젝트 워크스페이스에서 만들고 Game Business Workspace 페이지에 '연결 추가')
 *   NOTION_TASKS_DB     업무 DB ID
 *   NOTION_MEETINGS_DB  회의록 DB ID (선택. 비우면 회의록은 안 보냄)
 *   NOTION_PEOPLE_MAP   {"노션 사용자 ID": "닉네임"}  ← notionSetup 로그에 사용자 ID가 나온다. 실명은 저장소·사이트로 안 나감
 *   NOTION_SYNC         (자동) 일감 ID ↔ 노션 페이지 · 마지막으로 맞춘 상태
 *
 * 처음 한 번: NOTION_TOKEN 넣고 notionSetup 실행 → 로그의 DB ID · 사용자 ID로 나머지 속성을 채우고 한 번 더 실행.
 * 끄려면 NOTION_TASKS_DB 속성을 지운다.
 */

var NOTION_API = 'https://api.notion.com/v1/';
var NOTION_VERSION = '2022-06-28';
var NOTION_PROP = { title: '업무명', status: '상태', who: '담당자', due: '마감일' };
// 노션 상태 → 사이트 상태 (모르는 상태는 할 일)
var NOTION_STATUS = { '제안': 'todo', '할 일': 'todo', '시작 전': 'todo', '보류': 'todo', '진행': 'doing', '진행 중': 'doing', '검토': 'doing', '완료': 'done' };
// 사이트 상태 → 노션에 쓸 상태 이름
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
    var state = JSON.parse(p.getProperty('NOTION_SYNC') || '{}');
    var people = JSON.parse(p.getProperty('NOTION_PEOPLE_MAP') || '{}');
    var plan = notionPlan(d.tasks, notionPages_(), state, people);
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
    plan.creates.forEach(function (x) { state[x.id] = { page: notionFetch_('post', 'pages', { parent: { database_id: p.getProperty('NOTION_TASKS_DB') }, properties: x.props }).id, st: x.st }; });
    plan.patches.forEach(function (x) { notionFetch_('patch', 'pages/' + x.page, { properties: x.props }); });
    Object.keys(plan.state).forEach(function (k) { state[k] = plan.state[k]; });
    p.setProperty('NOTION_SYNC', JSON.stringify(state));
    if (first) p.setProperty('STUDY_TOLD', JSON.stringify(told));
    out = { created: plan.creates.length, imported: plan.imports.length, pulled: plan.pulls.length };
  } finally { lock.releaseLock(); }
  if (out.imported || out.pulled) studyOnChange();   // 사이트 · 폼 · 새 배정 알림 (시트를 고쳤을 때와 같은 흐름)
  return out;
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

// 노션에서 팀원이 바꾼 상태를 시트 줄에 적는다 (폼으로 기록했을 때와 같은 칸 · 같은 알림)
function notionPullRow_(sh, x, today) {
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (s_(rows[i][0]) !== x.id) continue;
    var nick = s_(rows[i][1]) || '(담당 없음)', title = s_(rows[i][2]);
    if (x.st === 'done') {
      var began = studyIso_(rows[i][7]) || studyIso_(rows[i][3]) || today;
      sh.getRange(i + 1, 6, 1, 4).setValues([['완료', today, began, studyTook(began, today)]]);
      notify_('schedule', '✅ **' + nick + '**님이 \'' + title + '\' 일감을 완료했어요! 🎉 (노션)');
    } else if (x.st === 'doing') {
      sh.getRange(i + 1, 6).setValue('진행 중');
      if (!studyIso_(rows[i][7])) sh.getRange(i + 1, 8).setValue(today);
      notify_('schedule', '🛠️ **' + nick + '**님이 \'' + title + '\' 일감을 시작했어요. (노션)');
    } else {
      sh.getRange(i + 1, 6).setValue('할 일');
    }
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

// 시트 일감 · 노션 페이지 · 지난번 맞춘 상태 → 할 일 목록
//   creates: 노션에 새로 만들 일감  patches: 노션에서 고칠 칸  pulls: 노션에서 바뀐 상태를 시트로
//   imports: 노션에서만 있는 일감을 시트로  state: 새로 기억할 {일감 ID: {page, st}}
function notionPlan(tasks, pages, state, people) {
  var s = function (x) { return x == null ? '' : String(x).trim(); };
  var iso = function (x) { x = s(x).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : ''; };
  var text = function (p) { return p ? (p[p.type] || []).map(function (x) { return x.plain_text; }).join('') : ''; };
  var userOf = {}; Object.keys(people || {}).forEach(function (id) { userOf[people[id]] = id; });   // 닉네임 → 노션 사용자 ID
  var byPage = {}, mine = {}, out = { creates: [], patches: [], pulls: [], imports: [], state: {} };
  (pages || []).forEach(function (pg) { if (pg && !pg.archived && !pg.in_trash) byPage[pg.id] = pg; });
  Object.keys(state || {}).forEach(function (k) { mine[state[k].page] = 1; });

  var read = function (pg) {
    var P = pg.properties || {}, st = P[NOTION_PROP.status] || {}, dt = (P[NOTION_PROP.due] || {}).date || {};
    var who = ((P[NOTION_PROP.who] || {}).people || []).map(function (u) { return u.id; });
    return { title: s(text(P[NOTION_PROP.title])), stType: st.type || 'status', st: NOTION_STATUS[s((st.status || st.select || {}).name)] || 'todo',
             who: who, start: dt.end ? iso(dt.start) : '', due: iso(dt.end) || iso(dt.start) };
  };
  var want = function (t, stType, withStatus) {
    var P = {}, who = userOf[t.nick];
    P[NOTION_PROP.title] = { title: [{ text: { content: t.title } }] };
    P[NOTION_PROP.who] = { people: who ? [{ id: who }] : [] };
    P[NOTION_PROP.due] = { date: t.due ? (t.start && t.start < t.due ? { start: t.start, end: t.due } : { start: t.due }) : null };
    if (withStatus) { var n = { name: NOTION_NAME[t.status] }; P[NOTION_PROP.status] = stType === 'select' ? { select: n } : { status: n }; }
    return P;
  };

  (tasks || []).forEach(function (t) {
    var last = (state || {})[t.id], pg = last && byPage[last.page];
    if (!last) { out.creates.push({ id: t.id, st: t.status, props: want(t, 'status', true) }); return; }
    if (!pg) return;   // 노션에서 지웠으면 다시 만들지 않는다
    var n = read(pg), sheetMoved = t.status !== last.st, notionMoved = n.st !== last.st;
    if (notionMoved && !sheetMoved) {   // 팀원이 노션에서 상태만 바꿈 → 시트로
      out.pulls.push({ id: t.id, st: n.st });
      out.state[t.id] = { page: last.page, st: n.st };
      t = Object.assign({}, t, { status: n.st });
    } else {
      out.state[t.id] = { page: last.page, st: t.status };
    }
    var whoId = userOf[t.nick] || '';
    var same = n.title === t.title && n.due === (t.due || '') && n.start === (t.start && t.due && t.start < t.due ? t.start : '') &&
               n.who.join(',') === whoId && n.st === t.status;
    if (!same) out.patches.push({ page: last.page, props: want(t, n.stType, n.st !== t.status) });
  });

  // 노션에만 있는 일감 → 시트로 (지민이 오피스에서 배분)
  Object.keys(byPage).forEach(function (id) {
    if (mine[id]) return;
    var n = read(byPage[id]); if (!n.title) return;
    var nick = ''; n.who.some(function (u) { if (people[u]) { nick = people[u]; return true; } return false; });
    var tid = 'n' + id.replace(/-/g, '').slice(-8);
    out.imports.push({ id: tid, page: id, nick: nick, title: n.title, start: n.start, due: n.due, status: n.st });
    out.state[tid] = { page: id, st: n.st };
  });
  return out;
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
  module.exports = { notionPlan: notionPlan, notionMeetingBlocks: notionMeetingBlocks };
}
