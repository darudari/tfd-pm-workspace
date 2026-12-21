/**
 * 노션 업무 DB = 일감 원본 (study_board.gs 와 같은 Apps Script 프로젝트에 새 파일 `notion_tasks` 로 붙여 넣기)
 * AI 호출 없음. 노션 API는 무료라 운영 비용 0.
 *
 * 흐름: 노션 Game Business Workspace 의 업무 DB (업무명 · 상태 · 담당자 · 마감일)
 *       → 15분마다 notionSync → study.json (닉네임 · 일감 제목 · 날짜 · 상태만) → 오피스 · 일정 관리 탭
 *       → 새로 배정된 일감은 디스코드 #pm-일정알림
 *       멤버가 활동 기록 폼에서 '시작했어요' · '완료했어요' 를 고르면 노션 상태도 '진행' · '완료' 로 바뀐다.
 * 멤버 · 일정 · 로드맵 · 불참 · 폼은 지금처럼 `스터디 관리` 시트에 그대로 둔다.
 *
 * 스크립트 속성 (저장소에는 절대 적지 않는다)
 *   NOTION_TOKEN       노션 내부 연동 키 (팀프로젝트 워크스페이스에서 만들고, 업무 DB 페이지에 '연결 추가')
 *   NOTION_TASKS_DB    업무 DB ID (비워 두면 notionSetup 이 연동이 볼 수 있는 DB 목록을 로그에 보여 준다)
 *   NOTION_PEOPLE_MAP  {"노션 담당자 이름 또는 사용자 ID": "닉네임"}  ← 실명은 여기에만. 없는 사람은 미배정으로 나간다
 *
 * 처음 한 번: 속성을 넣고 notionSetup 실행 → 허용. 지금 있는 일감은 '이미 알림'으로 표시해서 한꺼번에 알림이 가지 않는다.
 * 끄려면 NOTION_TASKS_DB 속성을 지우면 된다 (다시 시트 '일감' 탭을 쓴다).
 */

var NOTION_API = 'https://api.notion.com/v1/';
var NOTION_VERSION = '2022-06-28';
// 노션 상태 → 사이트 상태. 모르는 상태는 할 일
var NOTION_STATUS = { '제안': 'todo', '할 일': 'todo', '시작 전': 'todo', '보류': 'todo', '진행': 'doing', '진행 중': 'doing', '검토': 'doing', '완료': 'done' };
// 폼 기록 → 노션에 쓸 상태 이름
var NOTION_WRITE = { doing: '진행', done: '완료' };
var NOTION_PROP = { title: '업무명', status: '상태', who: '담당자', due: '마감일', start: '시작일' };

function notionOn_() {
  var p = PropertiesService.getScriptProperties();
  return !!(p.getProperty('NOTION_TOKEN') && p.getProperty('NOTION_TASKS_DB'));
}

function notionSetup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('NOTION_TOKEN')) throw new Error('스크립트 속성 NOTION_TOKEN 을 먼저 넣어 주세요.');
  if (!p.getProperty('NOTION_TASKS_DB')) {
    var r = notionFetch_('post', 'search', { filter: { property: 'object', value: 'database' } });
    (r.results || []).forEach(function (db) {
      Logger.log((db.title || []).map(function (x) { return x.plain_text; }).join('') + ' → ' + db.id);
    });
    Logger.log('업무 DB의 ID를 NOTION_TASKS_DB 속성에 넣고 다시 실행하세요. 목록이 비면 노션 페이지에서 연결 추가를 확인하세요.');
    return;
  }
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'notionSync') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('notionSync').timeBased().everyMinutes(15).create();
  // 지금 있는 일감은 알림을 보낸 것으로 친다 (첫 실행에 13개가 한꺼번에 울리지 않게)
  var ss = studyBook_(), d = studyRead_(ss), told = JSON.parse(p.getProperty('STUDY_TOLD') || '{}');
  d.tasks.forEach(function (t) { told[t.id] = 1; });
  p.setProperty('STUDY_TOLD', JSON.stringify(told));
  studyPublish_(ss, studyForm_(ss));
  Logger.log('노션 일감 ' + d.tasks.length + '개를 읽었어요. 담당자가 이어진 일감: ' + d.tasks.filter(function (t) { return t.who; }).length + '개');
}

// 15분마다: 노션에서 바뀐 일감을 반영하고 새 배정은 디스코드로 알린다 (시트를 고쳤을 때와 같은 흐름)
function notionSync() {
  if (notionOn_()) studyOnChange();
}

// study_board.gs 의 studyRead_ 가 부른다. 노션이 꺼져 있으면 null → 시트 '일감' 탭을 그대로 쓴다
function notionTasks_(byNick) {
  if (!notionOn_()) return null;
  var p = PropertiesService.getScriptProperties(), pages = [], cursor;
  do {
    var r = notionFetch_('post', 'databases/' + p.getProperty('NOTION_TASKS_DB') + '/query', cursor ? { start_cursor: cursor, page_size: 100 } : { page_size: 100 });
    pages = pages.concat(r.results || []);
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor);
  var people = JSON.parse(p.getProperty('NOTION_PEOPLE_MAP') || '{}');
  return notionTaskRows(pages, people, byNick);
}

// 폼에서 시작 · 완료를 고르면 노션 상태를 바꾼다. 맞는 일감이 없으면 false
function notionMark_(id, nick, kind) {
  if (!notionOn_() || !/^n\w+$/.test(id || '')) return false;
  var ss = studyBook_(), d = studyRead_(ss);
  var t = d.tasks.filter(function (x) { return x.id === id && x.nick === nick; })[0];
  if (!t || !t.page) return false;
  var page = notionFetch_('get', 'pages/' + t.page);
  var prop = (page.properties || {})[NOTION_PROP.status], name = NOTION_WRITE[kind];
  if (!prop || !name) return false;
  var body = {}; body[NOTION_PROP.status] = prop.type === 'status' ? { status: { name: name } } : { select: { name: name } };
  notionFetch_('patch', 'pages/' + t.page, { properties: body });
  notify_('schedule', kind === 'done' ? '✅ **' + nick + '**님이 \'' + t.title + '\' 일감을 완료했어요! 🎉'
                                      : '🛠️ **' + nick + '**님이 \'' + t.title + '\' 일감을 시작했어요.');
  return true;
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

// 노션 DB 행 → 일감 [{id, who, nick, title, start, due, status, done_at, page}]
// 담당자는 NOTION_PEOPLE_MAP 으로 닉네임이 된 사람만 이어진다. 실명은 여기서 버린다
function notionTaskRows(pages, people, byNick) {
  var s = function (x) { return x == null ? '' : String(x).trim(); };
  var iso = function (x) { x = s(x).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : ''; };
  var text = function (p) { return p ? (p[p.type] || []).map(function (x) { return x.plain_text; }).join('') : ''; };
  var out = [];
  (pages || []).forEach(function (pg) {
    if (!pg || pg.archived || pg.in_trash) return;
    var P = pg.properties || {}, title = s(text(P[NOTION_PROP.title]));
    if (!title) return;
    var st = P[NOTION_PROP.status], stName = st ? s((st.status || st.select || {}).name) : '';
    var nick = '';
    ((P[NOTION_PROP.who] || {}).people || []).some(function (u) {
      var n = people[u.id] || people[s(u.name)];
      if (n && byNick[n]) { nick = n; return true; }
      return false;
    });
    var dd = (P[NOTION_PROP.due] || {}).date || {}, sd = (P[NOTION_PROP.start] || {}).date || {};
    var due = iso(dd.end) || iso(dd.start), start = iso(sd.start) || (dd.end ? iso(dd.start) : '');
    var status = NOTION_STATUS[stName] || 'todo';
    out.push({ id: 'n' + s(pg.id).replace(/-/g, '').slice(-10), who: nick ? byNick[nick] : '', nick: nick, title: title,
               start: start, due: due, status: status,
               done_at: status === 'done' ? iso(pg.last_edited_time) : '', page: s(pg.id) });
  });
  return out;
}

if (typeof module !== 'undefined') {
  module.exports = { notionTaskRows: notionTaskRows };
}
