/**
 * 스터디 일감·일정·불참 관리 (meeting_notes.gs 와 같은 Apps Script 프로젝트에 새 파일로 붙여 넣기)
 * gh_, b64_, notify_, AGENT, ROOT_FOLDER_ID 는 meeting_notes.gs 것을 그대로 쓴다. AI 호출 없음 (비용 0).
 *
 * 관리자(지민) 쪽: `스터디 관리` 시트
 *   멤버  : 닉네임 | 로봇(mint·pudding·popo·mochi·coco) | 디스코드 ID(선택, 알림 멘션용)
 *   일감  : ID | 담당 | 일감 | 시작 | 마감 | 상태(할 일·진행 중·완료) | 완료일 | 실제 시작 | 걸린 기간
 *           (실제 시작·걸린 기간은 폼 기록으로 자동 채움. 관리자 시트에만 있고 홈페이지에는 안 나감)
 *   일정  : 날짜 | 시간 | 제목 | 장소
 *   로드맵: 단계 | 설명 | 상태(완료·진행 중·예정)
 *   불참  : 기록 시각 | 닉네임 | 날짜 | 일정 | 사유   ← 폼이 채움. 사유는 시트에만 (홈페이지로 안 나감)
 * 스터디원 쪽: `사업PM 스터디 활동 기록` 구글 폼 (닉네임 · 완료/진행 시작/불참 · 일감 · 날짜 · 사유)
 *
 * 흐름: 시트·폼이 바뀌면 → pm-meetings 저장소 study.json (닉네임만) → GitHub Actions가 홈페이지로 복사
 *       동시에 디스코드 #pm-일정알림 으로 사업PM될래용이 알림 (새 일감 · 완료 · 불참 · 마감 하루 전 · 회의 1시간 전)
 *
 * 처음 한 번: 함수 목록에서 studySetup 선택 → 실행 → 허용. 로그에 시트·폼 주소가 나온다.
 */

var STUDY = { file: '스터디 관리', form: '사업PM 스터디 활동 기록' };
var STUDY_STATUS = { '할 일': 'todo', '진행 중': 'doing', '완료': 'done' };
var STUDY_ROAD = { '완료': 'done', '진행 중': 'now', '예정': 'next' };
var STUDY_KIND = { done: '완료했어요', start: '시작했어요', absent: '불참 신고' };
var STUDY_MAIL_HEADER = '구글 메일 (폼 로그인 확인용, 공개 안 됨)';
// 로봇 칸에는 색 이름을 써도 된다
var STUDY_COLOR = { '민트': 'mint', '옐로우': 'pudding', '노랑': 'pudding', '퍼플': 'popo', '보라': 'popo', '코랄': 'mochi', '분홍': 'mochi', '오렌지': 'coco', '주황': 'coco' };
var STUDY_HOME = 'https://darudari.github.io/tfd-pm-workspace/?tab=study#me';   // Workspace 일정 관리 탭

// ---------- 처음 한 번 ----------

function studySetup() {
  var ss = studyBook_();
  var form = studyForm_(ss);
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['studyOnForm', 'studyOnChange', 'studyHourly'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('studyOnForm').forSpreadsheet(ss).onFormSubmit().create();
  ScriptApp.newTrigger('studyOnChange').forSpreadsheet(ss).onChange().create();
  ScriptApp.newTrigger('studyHourly').timeBased().everyHours(1).create();
  studyPublish_(ss, form);
  Logger.log('시트: ' + ss.getUrl());
  Logger.log('폼(멤버용): ' + form.getPublishedUrl());
}

function studyBook_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('STUDY_SHEET_ID');
  if (id) { var old = SpreadsheetApp.openById(id); studyMemberHeader_(old); return old; }
  var ss = SpreadsheetApp.create(STUDY.file);
  DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(ROOT_FOLDER_ID));
  var tabs = {
    '멤버': [['닉네임', '로봇', '디스코드 ID', STUDY_MAIL_HEADER], ['민트', 'mint', '', ''], ['푸딩', 'pudding', '', ''], ['포포', 'popo', '', ''], ['모찌', 'mochi', '', '']],
    '일감': [STUDY_TASK_HEADER],
    '일정': [['날짜', '시간', '제목', '장소'], ['2026-12-20', '22:00', '프로젝트 방향성 단체 회의', '디스코드']],
    '로드맵': [['단계', '설명', '상태'], ['게임 개발', 'AI 활용해서 게임 하나 완성', '진행 중']],
    '불참': [['기록 시각', '닉네임', '날짜', '일정', '사유']]
  };
  var first = ss.getSheets()[0];
  Object.keys(tabs).forEach(function (name, i) {
    var sh = i === 0 ? first.setName(name) : ss.insertSheet(name);
    sh.getRange(1, 1, tabs[name].length, tabs[name][0].length).setValues(tabs[name]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, tabs[name][0].length).setFontWeight('bold');
  });
  var st = ss.getSheetByName('일감');
  st.getRange('F2:F500').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['할 일', '진행 중', '완료']).build());
  st.getRange('D2:E500').setNumberFormat('yyyy-mm-dd');
  st.getRange('G2:G500').setNumberFormat('yyyy-mm-dd');
  ss.getSheetByName('로드맵').getRange('C2:C20').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['완료', '진행 중', '예정']).build());
  p.setProperty('STUDY_SHEET_ID', ss.getId());
  return ss;
}

function studyForm_(ss) {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('STUDY_FORM_ID');
  if (id) { var old = FormApp.openById(id); studyFormLogin_(old); return old; }
  var f = FormApp.create(STUDY.form)
    .setDescription('끝낸 일감, 시작한 일감, 못 오는 일정을 알려 주세요. 사업PM될래용이 홈페이지와 디스코드에 반영해요.')
    .setLimitOneResponsePerUser(false);
  studyFormLogin_(f);
  DriveApp.getFileById(f.getId()).moveTo(DriveApp.getFolderById(ROOT_FOLDER_ID));
  f.addListItem().setTitle('닉네임').setRequired(true);
  f.addMultipleChoiceItem().setTitle('무엇을 기록할까요?').setChoiceValues(['완료했어요', '시작했어요', '불참 신고']).setRequired(true);
  f.addListItem().setTitle('일감 (완료·시작일 때)').setHelpText('내 일감을 고르세요');
  f.addDateItem().setTitle('불참 날짜 (불참일 때)');
  f.addParagraphTextItem().setTitle('사유·메모 (선택)').setHelpText('사유는 관리자만 봐요. 홈페이지에 나오지 않아요.');
  f.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  p.setProperty('STUDY_FORM_ID', f.getId());
  return f;
}

// ---------- 트리거 ----------

var STUDY_TASK_HEADER = ['ID', '담당', '일감', '시작', '마감', '상태', '완료일', '실제 시작', '걸린 기간'];

// 걸린 기간: 시작한 날부터 완료한 날까지 (같은 날 시작·완료 = 1일). 대략적인 값 (중간에 쉰 날도 포함)
function studyTook(started, done) {
  var a = Date.parse(started), b = Date.parse(done);
  if (isNaN(a) || isNaN(b) || b < a) return '';
  return (Math.round((b - a) / 864e5) + 1) + '일';
}

// 예전에 만든 시트에도 '실제 시작'·'걸린 기간' 머리글을 붙인다 (있으면 그대로)
function studyTaskHeader_(sh) {
  var n = STUDY_TASK_HEADER.length, head = sh.getRange(1, 1, 1, n).getValues()[0];
  if (s_(head[7]) && s_(head[8])) return;
  sh.getRange(1, 8, 1, 2).setValues([STUDY_TASK_HEADER.slice(7)]).setFontWeight('bold');
}

function studyOnForm(e) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var ss = studyBook_(), v = e.namedValues || {};
    var pick = function (k) { var x = v[k]; return s_(x && x[0]); };
    var nick = pick('닉네임'), kind = pick('무엇을 기록할까요?'), task = pick('일감 (완료·시작일 때)');
    var date = pick('불참 날짜 (불참일 때)'), memo = pick('사유·메모 (선택)');
    // 멤버는 지민이 정한 칸만 기록할 수 있다: 멤버 탭에 없는 닉네임·모르는 기록 종류는 무시 (시트·구성은 못 바꿈)
    var mail = s_(e.response && e.response.getRespondentEmail ? e.response.getRespondentEmail() : pick('이메일 주소') || pick('Email Address'));
    if (!studyMemberOk(studyRead_(ss).members, nick, mail)) return;   // 로그인한 구글 메일이 멤버 탭의 그 닉네임 메일과 같을 때만
    if ([STUDY_KIND.done, STUDY_KIND.start, STUDY_KIND.absent].indexOf(kind) < 0) return;
    var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
    if (kind === '불참 신고') {
      date = studyIso_(date) || now;
      var title = studyEventOn_(ss, date);
      ss.getSheetByName('불참').appendRow([new Date(), nick, date, title, memo]);
      notify_('schedule', '🙋 **' + nick + '**님이 ' + date + (title ? ' \'' + title + '\'' : '') + ' 불참을 알렸어요.');
    } else {
      var id = (task.match(/\[(\w+)\]\s*$/) || [])[1];
      if (typeof notionMark_ === 'function' && notionMark_(id, nick, kind === '완료했어요' ? 'done' : 'doing')) { studyPublish_(ss, studyForm_(ss)); return; }
      var sh = ss.getSheetByName('일감'); studyTaskHeader_(sh);
      var rows = sh.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        if (s_(rows[i][0]) !== id || s_(rows[i][1]) !== nick) continue;
        if (kind === '완료했어요') {
          var began = studyIso_(rows[i][7]) || studyIso_(rows[i][3]) || now;   // 실제 시작 → 없으면 계획 시작 → 없으면 오늘
          sh.getRange(i + 1, 6, 1, 4).setValues([['완료', now, began, studyTook(began, now)]]);
          notify_('schedule', '✅ **' + nick + '**님이 \'' + s_(rows[i][2]) + '\' 일감을 완료했어요! 🎉');
        } else {
          sh.getRange(i + 1, 6).setValue('진행 중');
          if (!studyIso_(rows[i][7])) sh.getRange(i + 1, 8).setValue(now);   // 처음 시작한 날만 남김
          notify_('schedule', '🛠️ **' + nick + '**님이 \'' + s_(rows[i][2]) + '\' 일감을 시작했어요.');
        }
        break;
      }
    }
    studyPublish_(ss, studyForm_(ss));
  } finally { lock.releaseLock(); }
}

// 시트를 고치면 (지민 또는 사업PM될래용) 바로 반영하고, 새로 생긴 일감은 디스코드로 알린다
function studyOnChange() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    var ss = studyBook_(), d = studyRead_(ss), p = PropertiesService.getScriptProperties();
    var told = JSON.parse(p.getProperty('STUDY_TOLD') || '{}'), fresh = [];
    d.tasks.forEach(function (t) { if (!told[t.id] && t.status !== 'done') { told[t.id] = 1; fresh.push(t); } });
    if (fresh.length) {
      p.setProperty('STUDY_TOLD', JSON.stringify(told));
      notify_('schedule', ['📌 **새 일감이 배정됐어요**'].concat(fresh.map(function (t) {
        return '- ' + studyMention_(d, t.who) + ' ' + t.title + (t.due ? ' (~' + t.due + ')' : '');
      })).concat(['일정 관리: <' + STUDY_HOME + '>']).join('\n'));
    }
    studyPublish_(ss, studyForm_(ss));
  } finally { lock.releaseLock(); }
}

// 매시간: 마감 하루 전·지난 일감 알림 (오전 9시 한 번), 1시간 안에 시작하는 일정 알림
function studyHourly() {
  var ss = studyBook_(), d = studyRead_(ss), p = PropertiesService.getScriptProperties();
  var now = new Date(), today = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd');
  var hour = +Utilities.formatDate(now, 'Asia/Seoul', 'H');
  var sent = JSON.parse(p.getProperty('STUDY_SENT') || '{}');
  if (hour === 9 && !sent['due' + today]) {
    var tmr = Utilities.formatDate(new Date(now.getTime() + 864e5), 'Asia/Seoul', 'yyyy-MM-dd');
    var lines = studyDueLines(d, today, tmr);
    if (lines.length) notify_('schedule', ['⏰ **오늘의 일감 체크**'].concat(lines).concat(['끝냈으면 활동 기록: <' + STUDY_HOME + '>']).join('\n'));
    sent['due' + today] = 1;
  }
  d.events.forEach(function (e) {
    if (!e.time) return;
    var at = new Date(e.date + 'T' + e.time + ':00+09:00'), mins = (at - now) / 6e4, key = 'ev' + e.date + e.time + e.title;
    if (mins > 0 && mins <= 75 && !sent[key]) {
      var abs = d.absences.filter(function (a) { return a.date === e.date; }).map(function (a) { return a.nick; });
      notify_('schedule', '📣 곧 **' + e.title + '** 시작해요 (' + e.time + (e.where ? ' · ' + e.where : '') + ')' + (abs.length ? '\n불참: ' + abs.join(', ') : ''));
      sent[key] = 1;
    }
  });
  Object.keys(sent).forEach(function (k) { if (k.replace(/^(due|ev)/, '').slice(0, 10) < today) delete sent[k]; });
  p.setProperty('STUDY_SENT', JSON.stringify(sent));
  studyPublish_(ss, studyForm_(ss));
}

// ---------- 읽기 · 올리기 ----------

function studyRows_(ss, name) {
  var sh = ss.getSheetByName(name); if (!sh) return [];
  var v = sh.getDataRange().getValues(); v.shift();
  return v.filter(function (r) { return r.some(function (x) { return s_(x); }); });
}

function studyIso_(x) {
  if (x instanceof Date) return Utilities.formatDate(x, 'Asia/Seoul', 'yyyy-MM-dd');
  var m = s_(x).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
}

function studyHm_(x) {
  if (x instanceof Date) return Utilities.formatDate(x, 'Asia/Seoul', 'HH:mm');
  var m = s_(x).match(/(\d{1,2}):(\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}

function studyRead_(ss) {
  var members = studyRows_(ss, '멤버').map(function (r, i) { return { id: 'm' + (i + 1), nick: s_(r[0]), robot: studyRobot(r[1]), discord: s_(r[2]), mail: s_(r[3]).toLowerCase() }; })
    .filter(function (m) { return m.nick; });
  var byNick = {}; members.forEach(function (m) { byNick[m.nick] = m.id; });
  byNick[AGENT] = 'admin';   // 사업PM될래용(관리자)도 일감을 맡을 수 있다
  var sh = ss.getSheetByName('일감'), rows = studyRows_(ss, '일감'), tasks = [];
  rows.forEach(function (r, i) {
    var id = s_(r[0]);
    if (!id && s_(r[2])) { id = 't' + Utilities.getUuid().slice(0, 6); sh.getRange(i + 2, 1).setValue(id); }  // ID 비면 채움
    if (!id || !s_(r[2])) return;
    tasks.push({ id: id, who: byNick[s_(r[1])] || '', nick: s_(r[1]), title: s_(r[2]), start: studyIso_(r[3]), due: studyIso_(r[4]),
                 status: STUDY_STATUS[s_(r[5])] || 'todo', done_at: studyIso_(r[6]) });
  });
  var nt = typeof notionTasks_ === 'function' ? notionTasks_(byNick) : null;   // 노션 업무 DB가 켜져 있으면 일감 원본은 노션 (notion_tasks.gs)
  if (nt) tasks = nt;
  var events = studyRows_(ss, '일정').map(function (r) { return { date: studyIso_(r[0]), time: studyHm_(r[1]), title: s_(r[2]), where: s_(r[3]) }; })
    .filter(function (e) { return e.date && e.title; });
  var roadmap = studyRows_(ss, '로드맵').map(function (r) { return { name: s_(r[0]), note: s_(r[1]), status: STUDY_ROAD[s_(r[2])] || 'next' }; });
  var absences = studyRows_(ss, '불참').map(function (r) { return { who: byNick[s_(r[1])] || '', nick: s_(r[1]), date: studyIso_(r[2]), title: s_(r[3]) }; })
    .filter(function (a) { return a.who && a.date; });
  return { members: members, tasks: tasks, events: events, roadmap: roadmap, absences: absences };
}

function studyPublish_(ss, form) {
  var d = studyRead_(ss);
  // 폼 선택지를 지금 시트에 맞춘다
  var items = form.getItems();
  var nickItem = items.filter(function (x) { return x.getTitle() === '닉네임'; })[0];
  var taskItem = items.filter(function (x) { return x.getTitle() === '일감 (완료·시작일 때)'; })[0];
  if (nickItem && d.members.length) nickItem.asListItem().setChoiceValues(d.members.map(function (m) { return m.nick; }));
  var open = d.tasks.filter(function (t) { return t.status !== 'done' && t.nick; }).map(function (t) { return t.nick + ' · ' + t.title + ' [' + t.id + ']'; });
  if (taskItem) taskItem.asListItem().setChoiceValues(open.length ? open : ['(남은 일감 없음)']);
  studyWhoPicker_(ss, d);
  var json = studyJson(d, form.getPublishedUrl(), studyNameEntry_(form, nickItem), ss.getUrl(),
                       Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'));
  var cur = gh_('get', 'study.json'), body = { message: '스터디 관리 갱신', content: b64_(json) };
  if (cur.code === 200) {
    var old = Utilities.newBlob(Utilities.base64Decode(cur.json.content.replace(/\n/g, ''))).getDataAsString('UTF-8');
    if (old.replace(/"updated": "[^"]*"/, '') === json.replace(/"updated": "[^"]*"/, '')) return;  // 바뀐 게 없으면 안 올림
    body.sha = cur.json.sha;
  }
  var r = gh_('put', 'study.json', body);
  if (r.code !== 200 && r.code !== 201) throw new Error('study.json 저장 실패: HTTP ' + r.code);
}

// 회의록에서 나온 할 일을 일감 탭에 넣는다. 담당은 회의록 속 이름 → 닉네임 (스크립트 속성 STUDY_NAME_MAP, 실명은 저장소에 두지 않음).
// 모르는 이름이면 담당을 비워 두고 지민이 드롭다운으로 고른다. 같은 일감·마감이 이미 있으면 다시 넣지 않는다
function studyAddTodos_(todos, date) {
  if (!todos || !todos.length) return 0;
  var ss = studyBook_(), sh = ss.getSheetByName('일감'); studyTaskHeader_(sh);
  var map = JSON.parse(PropertiesService.getScriptProperties().getProperty('STUDY_NAME_MAP') || '{}');
  var have = {}; studyRows_(ss, '일감').forEach(function (r) { have[s_(r[2]) + '|' + studyIso_(r[4])] = 1; });
  var nicks = studyRead_(ss).members.map(function (m) { return m.nick; }).concat([AGENT]);
  var rows = studyTodoRows(todos, map, nicks, date).filter(function (r) { return !have[r[2] + '|' + r[4]]; });
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 6).setValues(rows);
  return rows.length;
}

// 일감 탭 '담당' 칸을 멤버 닉네임 드롭다운으로 (지민이 클릭해서 배분. 비워 두면 미배정)
function studyWhoPicker_(ss, d) {
  var sh = ss.getSheetByName('일감'); if (!sh || !d.members.length) return;
  var rule = SpreadsheetApp.newDataValidation().requireValueInList(d.members.map(function (m) { return m.nick; }).concat([AGENT]), true)
    .setAllowInvalid(false).setHelpText('담당자를 고르세요 (비워 두면 미배정)').build();
  sh.getRange(2, 2, Math.max(sh.getMaxRows() - 1, 1), 1).setDataValidation(rule);
}

// 미리 채운 링크에서 닉네임 칸의 entry 번호를 알아낸다 (개인 링크로 열면 닉네임이 미리 골라져 있게)
function studyNameEntry_(form, nickItem) {
  if (!nickItem) return '';
  var choices = nickItem.asListItem().getChoices();
  if (!choices.length) return '';
  var url = form.createResponse().withItemResponse(nickItem.asListItem().createResponse(choices[0].getValue())).toPrefilledUrl();
  var m = url.match(/(entry\.\d+)=/);
  return m ? m[1] : '';
}

function studyEventOn_(ss, date) {
  var e = studyRead_(ss).events.filter(function (x) { return x.date === date; })[0];
  return e ? e.title : '';
}

function studyMention_(d, who) {
  var m = d.members.filter(function (x) { return x.id === who; })[0];
  return m ? '**' + m.nick + '**' : '**(담당 없음)**';
}

// 폼: 구글 로그인 필수 + 로그인한 메일 자동 기록 (멤버가 따로 적지 않음)
function studyFormLogin_(f) {
  try { f.setEmailCollectionType(FormApp.EmailCollectionType.VERIFIED); } catch (err) { f.setCollectEmail(true); }
}

// 예전에 만든 시트에도 메일 칸 제목을 넣어 둔다
function studyMemberHeader_(ss) {
  var sh = ss.getSheetByName('멤버'); if (!sh) return;
  if (!s_(sh.getRange(1, 4).getValue())) sh.getRange(1, 4).setValue(STUDY_MAIL_HEADER).setFontWeight('bold');
}

// ========== 순수 함수 ==========

// 회의록 할 일 → 일감 탭 줄 [ID, 담당, 일감, 시작(회의 날), 마감, 상태]. 담당은 닉네임만 (모르면 빈칸)
function studyTodoRows(todos, map, nicks, date) {
  var s_ = function (x) { return x == null ? '' : String(x).trim(); };   // 순수 함수: meeting_notes.gs 없이도 돈다
  var nick = function (w) { w = s_(w); return nicks.indexOf(w) >= 0 ? w : (map[w] && nicks.indexOf(map[w]) >= 0 ? map[w] : ''); };
  var start = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
  return todos.filter(function (t) { return t && s_(t.what); }).map(function (t) {
    var due = /^\d{4}-\d{2}-\d{2}$/.test(s_(t.due)) ? s_(t.due) : '';
    return ['', nick(t.who), s_(t.what), start, due, '할 일'];
  });
}

function studyRobot(x) {
  var v = String(x == null ? '' : x).trim();
  if (STUDY_COLOR[v]) return STUDY_COLOR[v];
  return ['mint', 'pudding', 'popo', 'mochi', 'coco'].indexOf(v.toLowerCase()) >= 0 ? v.toLowerCase() : 'coco';
}

// 폼 기록을 받아 줄지: 멤버 탭에 있는 닉네임이고, 그 줄의 메일과 로그인 메일이 같아야 한다 (메일 칸이 비면 받지 않음)
function studyMemberOk(members, nick, mail) {
  mail = String(mail || '').trim().toLowerCase();
  return !!mail && members.some(function (m) { return m.nick === nick && m.mail && m.mail === mail; });
}


function studyJson(d, formUrl, nameEntry, sheetUrl, now) {
  // 멤버 탭에 구글 메일이 아직 없는 사람은 오피스에서 숨긴다 (메일을 넣으면 다음 반영 때 다시 나온다). 그 사람의 일감·불참도 같이 숨김
  var shown = { admin: 1 }; d = Object.assign({}, d);
  d.members = d.members.filter(function (m) { if (m.mail) shown[m.id] = 1; return !!m.mail; });
  d.tasks = d.tasks.filter(function (t) { return !t.who || shown[t.who]; });
  d.absences = d.absences.filter(function (a) { return shown[a.who]; });
  var out = {
    updated: now, form_url: formUrl, form_name_entry: nameEntry,   // 관리 시트 주소는 공개로 내보내지 않는다 (관리는 지민·사업PM될래용만)
    roadmap: d.roadmap, admin: { nick: AGENT, robot: 'luda' },
    members: d.members.map(function (m) { return { id: m.id, nick: m.nick, robot: m.robot }; }),
    events: d.events,
    tasks: d.tasks.map(function (t) { return { id: t.id, who: t.who, title: t.title, start: t.start, due: t.due, status: t.status, done_at: t.done_at }; }),
    absences: d.absences.map(function (a) { return { who: a.who, date: a.date, title: a.title }; })  // 사유는 빼고
  };
  return JSON.stringify(out, null, 1) + '\n';
}

function studyDueLines(d, today, tmr) {
  var nick = {}; d.members.forEach(function (m) { nick[m.id] = m.nick; });
  var lines = [];
  d.tasks.filter(function (t) { return t.status !== 'done' && t.due; }).forEach(function (t) {
    var who = '**' + (nick[t.who] || t.nick || '?') + '**';
    if (t.due < today) lines.push('- 🔴 ' + who + ' \'' + t.title + '\' 마감(' + t.due + ')이 지났어요');
    else if (t.due === today) lines.push('- 🟠 ' + who + ' \'' + t.title + '\' 오늘 마감');
    else if (t.due === tmr) lines.push('- 🟡 ' + who + ' \'' + t.title + '\' 내일 마감');
  });
  return lines;
}

if (typeof module !== 'undefined') {
  module.exports = { studyTodoRows: studyTodoRows, studyJson: studyJson, studyDueLines: studyDueLines, studyTook: studyTook, studyMemberOk: studyMemberOk, studyRobot: studyRobot };
}
