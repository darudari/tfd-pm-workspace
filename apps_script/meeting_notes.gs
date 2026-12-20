/**
 * 라운지 회의 녹음 자동 정리 (구글 Apps Script, 스터디 공유 드라이브 주인 계정에서 실행)
 *
 * 하는 일 (1시간마다, 새 녹음이 있을 때만 Gemini 호출)
 *  1. 공유 폴더 안 `회의 녹음` 폴더의 새 MP3를 Gemini로 녹취·정리
 *  2. 일정            → 디스코드 #pm-일정알림 + pm-meetings 저장소 schedule.json (GitHub 홈페이지가 가져감)
 *  3. 요약·시간 점검   → 디스코드 #pm-주간정리 + pm-meetings 저장소 meetings/날짜.md
 *  4. 개인·채용 정보   → `기업 분석`, `질문 정보 히스토리` 시트에 새 줄 추가 (첫 줄 열 이름만 읽음)
 *  5. 녹취록 전문      → `회의 녹음` 폴더 안 문서 (드라이브에만)
 *  처리한 녹음은 `회의 녹음/처리됨`으로 옮긴다. 실패하면 그대로 두고 다음 시간에 다시 한다.
 *
 * 이 코드는 위 두 시트와 `회의 녹음` 폴더 말고는 드라이브 파일을 열지 않는다.
 *
 * 설정 (프로젝트 설정 → 스크립트 속성)
 *  GEMINI_API_KEY            Gemini 키
 *  DISCORD_SUMMARY_WEBHOOK   #pm-주간정리 웹훅 주소
 *  DISCORD_SCHEDULE_WEBHOOK  #pm-일정알림 웹훅 주소 (없으면 위 주소로)
 *  GITHUB_TOKEN              pm-meetings 저장소에만 쓰기 권한이 있는 토큰
 *  (선택) GITHUB_REPO        기본 darudari/pm-meetings
 *  (선택) COMPANY_SHEET_URL, QUESTION_SHEET_URL  시트를 이름으로 못 찾을 때 주소
 * 처음 한 번: 함수 목록에서 setup 선택 → 실행 → 허용
 */

var ROOT_FOLDER_ID = '1nWDyhLgiu_jGwyTxgA9aLCS15tF2Lotk';
var RECORDING_FOLDER = '회의 녹음';
var SHEETS = { company: '기업 분석', question: '질문 정보 히스토리' };
var GEMINI = 'https://generativelanguage.googleapis.com';
var MODELS = ['gemini-3.8-flash', 'gemini-flash-latest'];
var AGENT = '사업PM될래용';
var KINDS = ['본론', '잡담', '반복', '대기·준비', '기술 문제'];
var MIME = { mp3: 'audio/mp3', m4a: 'audio/aac', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac', wav: 'audio/wav' };
var MAX_BYTES = 48 * 1024 * 1024;
// 공개로 나가는 글에 이런 말이 있으면 빼고 시트로만 보낸다 (Gemini 분류를 한 번 더 거르는 안전장치)
var SENSITIVE = /면접|채용|합격|불합격|서류\s?전형|자소서|자기소개서|포트폴리오|연봉|처우|오퍼|이직|퇴사|경력|레퍼런스\s?체크|코테|코딩\s?테스트|인적성|헤드헌|리크루터|지원서|지원했|지원하|공고|입사/;

// ---------- 처음 한 번 실행 ----------

function setup() {
  var p = PropertiesService.getScriptProperties();
  var missing = ['GEMINI_API_KEY', 'DISCORD_SUMMARY_WEBHOOK', 'GITHUB_TOKEN'].filter(function (k) { return !p.getProperty(k); });
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'run') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('run').timeBased().everyHours(1).create();
  var folder = recordingFolders_();
  sheet_('company');
  sheet_('question');
  Logger.log('준비 완료. 녹음 폴더: ' + folder.inbox.getUrl());
  if (missing.length) Logger.log('아직 없는 스크립트 속성: ' + missing.join(', '));
}

// ---------- 매시간 실행 ----------

function run() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var f = recordingFolders_();
    var it = f.inbox.getFiles();
    while (it.hasNext()) {
      var file = it.next();
      var ext = (file.getName().split('.').pop() || '').toLowerCase();
      if (!MIME[ext]) continue; // 녹취록 문서 등은 건너뜀
      if (file.getSize() > MAX_BYTES) {
        notify_('summary', '⚠️ 녹음 파일이 48MB를 넘어서 정리하지 못했어요. Craig에서 MP3로 다시 받아 `회의 녹음` 폴더에 넣어주세요.');
        file.moveTo(f.done);
        continue;
      }
      processFile_(file, MIME[ext], f);
      return; // 한 번에 하나만 (실행 시간 6분 제한)
    }
  } finally {
    lock.releaseLock();
  }
}

function processFile_(file, mime, f) {
  var date = meetingDate_(file);
  var headers = { company: headers_(sheet_('company')), question: headers_(sheet_('question')) };
  var result = transcribe_(file.getBlob(), mime, date, headers);
  var p = splitResult(result, headers);

  // 1) 드라이브: 녹취록 문서, 시트 줄 추가
  var doc = DocumentApp.create(date + ' ' + p.title + ' 녹취록');
  doc.getBody().setText(String(result.transcript || '(녹취록 없음)'));
  doc.saveAndClose();
  DriveApp.getFileById(doc.getId()).moveTo(f.inbox);
  appendRows_(sheet_('company'), headers.company, p.company);
  appendRows_(sheet_('question'), headers.question, p.question);

  // 2) GitHub (pm-meetings): 회의 정리, 일정
  var link = saveMeeting_(date, meetingMarkdown(date, p));
  var added = addSchedule_(p.schedule, date);

  // 3) 디스코드
  notify_('summary', discordSummary(date, p, link));
  if (added.length) notify_('schedule', discordSchedule(date, added));

  file.moveTo(f.done);
  Logger.log('처리 완료 ' + date + ': 요약 ' + p.summary.length + '줄, 새 일정 ' + added.length + '개, 시트 ' +
             (p.company.length + p.question.length) + '줄');
}

// ---------- 드라이브 ----------

function recordingFolders_() {
  var root = DriveApp.getFolderById(ROOT_FOLDER_ID);
  var inbox = childFolder_(root, RECORDING_FOLDER);
  return { inbox: inbox, done: childFolder_(inbox, '처리됨') };
}

function childFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function sheet_(key) {
  var prop = key === 'company' ? 'COMPANY_SHEET_URL' : 'QUESTION_SHEET_URL';
  var url = PropertiesService.getScriptProperties().getProperty(prop);
  if (url) {
    var byUrl = SpreadsheetApp.openByUrl(url);
    return byUrl.getSheetByName(SHEETS[key]) || byUrl.getSheets()[0];
  }
  // 1) 이름이 정확히 같은 스프레드시트 파일, 2) 이름에 그 말이 들어간 파일 순서로 찾는다
  var type = ' and mimeType = "application/vnd.google-apps.spreadsheet" and trashed = false';
  var queries = ['title = "' + SHEETS[key] + '"' + type, 'title contains "' + SHEETS[key] + '"' + type];
  for (var i = 0; i < queries.length; i++) {
    var it = DriveApp.searchFiles(queries[i]);
    if (it.hasNext()) {
      var ss = SpreadsheetApp.openById(it.next().getId());
      return ss.getSheetByName(SHEETS[key]) || ss.getSheets()[0];
    }
  }
  // 3) 다른 시트 파일 안의 같은 이름 탭 (두 시트가 한 파일의 탭일 때)
  var other = key === 'company' ? 'question' : 'company';
  var it2 = DriveApp.searchFiles('title contains "' + SHEETS[other] + '"' + type);
  if (it2.hasNext()) {
    var tab = SpreadsheetApp.openById(it2.next().getId()).getSheetByName(SHEETS[key]);
    if (tab) return tab;
  }
  throw new Error('`' + SHEETS[key] + '` 시트를 못 찾았어요. 스크립트 속성 ' + prop + '에 시트 주소를 넣어주세요.');
}

function headers_(sheet) {
  var n = sheet.getLastColumn();
  if (!n) return [];
  return sheet.getRange(1, 1, 1, n).getValues()[0].map(function (h) { return String(h).trim(); });
}

function appendRows_(sheet, headers, rows) {
  if (!rows.length || !headers.length) return;
  var values = rows.map(function (r) { return headers.map(function (h) { return r[h] == null ? '' : String(r[h]); }); });
  sheet.getRange(sheet.getLastRow() + 1, 1, values.length, headers.length).setValues(values);
}

function meetingDate_(file) {
  var m = file.getName().match(/(20\d\d)[-_.]?(\d\d)[-_.]?(\d\d)/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  return Utilities.formatDate(file.getDateCreated(), 'Asia/Seoul', 'yyyy-MM-dd');
}

// ---------- Gemini ----------

function prompt_(date, headers) {
  return [
    '너는 사업PM 스터디 디스코드 회의(한국어)를 정리하는 서기다. 회의 날짜는 ' + date + ' (한국 시간). 녹음을 듣고 아래 JSON 하나만 출력한다.',
    '{',
    ' "title": "회의 주제 한 줄",',
    ' "transcript": "말한 순서대로 받아쓴 전체 녹취록. 줄마다 [MM:SS] 시각과 화자(구분되면 화자1)를 붙인다",',
    ' "summary": ["공개해도 되는 논의 요약, 한 줄씩"],',
    ' "decisions": ["정한 것"],',
    ' "todos": [{"who": "담당자 또는 빈칸", "what": "할 일", "due": "YYYY-MM-DD 또는 빈칸"}],',
    ' "schedule": [{"date": "YYYY-MM-DD", "time": "HH:MM 또는 빈칸", "title": "일정 이름", "who": "관련 사람 또는 빈칸"}],',
    ' "time_use": [{"start": "MM:SS", "end": "MM:SS", "kind": "' + KINDS.join('|') + ' 중 하나", "note": "그 구간에서 한 일 짧게"}],',
    ' "time_tips": ["다음 회의 시간을 아끼는 구체적인 제안 1~3개"],',
    ' "company": [' + JSON.stringify(rowTemplate_(headers.company)) + '],',
    ' "question": [' + JSON.stringify(rowTemplate_(headers.question)) + ']',
    '}',
    '규칙',
    '- company 는 `기업 분석` 시트에 넣을 줄이다. 회의에서 나온 특정 회사에 대한 분석·정보만, 열 이름에 맞춰 채운다.',
    '- question 은 `질문 정보 히스토리` 시트에 넣을 줄이다. 면접 질문, 면접 후기, 채용 꿀팁, 지원 경험을 열 이름에 맞춰 채운다. 날짜 열이 있으면 ' + date + ' 를 쓴다.',
    '- 채용·면접·경력·이직·연봉, 특정 회사 내부 정보, 개인 사정은 summary, decisions, todos, schedule, time_use 의 note 어디에도 넣지 않는다. 면접 일정도 넣지 않는다.',
    '- time_use 는 녹음 처음부터 끝까지 빈틈없이 나눈다. 본론=안건 논의·결정, 잡담=안건과 무관한 이야기, 반복=이미 한 이야기를 다시 함, 대기·준비=사람 기다림·화면 공유 준비·침묵, 기술 문제=마이크·연결 문제.',
    '- 다음 주 화요일 같은 말은 회의 날짜 기준 실제 날짜로 바꾼다. 날짜를 알 수 없는 일정은 schedule 에 넣지 않는다.',
    '- 녹음에 없는 내용은 만들지 않는다. 해당 내용이 없으면 빈 배열.'
  ].join('\n');
}

function rowTemplate_(headers) {
  var o = {};
  (headers || []).forEach(function (h) { if (h) o[h] = '...'; });
  return o;
}

function transcribe_(blob, mime, date, headers) {
  var key = prop_('GEMINI_API_KEY');
  var bytes = blob.getBytes();
  var start = UrlFetchApp.fetch(GEMINI + '/upload/v1beta/files', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-goog-api-key': key, 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
               'X-Goog-Upload-Header-Content-Length': String(bytes.length), 'X-Goog-Upload-Header-Content-Type': mime },
    payload: JSON.stringify({ file: { display_name: 'meeting' } })
  });
  var h = start.getAllHeaders();
  var uploadUrl = h['x-goog-upload-url'] || h['X-Goog-Upload-URL'];
  if (!uploadUrl) throw new Error('Gemini 업로드 시작 실패: HTTP ' + start.getResponseCode());
  var file = JSON.parse(UrlFetchApp.fetch(uploadUrl, {
    method: 'post', payload: bytes, contentType: mime,
    headers: { 'x-goog-api-key': key, 'X-Goog-Upload-Command': 'upload, finalize', 'X-Goog-Upload-Offset': '0' }
  }).getContentText()).file;
  for (var i = 0; i < 30 && file.state === 'PROCESSING'; i++) {
    Utilities.sleep(4000);
    file = JSON.parse(UrlFetchApp.fetch(GEMINI + '/v1beta/' + file.name, { headers: { 'x-goog-api-key': key } }).getContentText());
  }
  if (file.state !== 'ACTIVE') throw new Error('Gemini 녹음 처리 실패: ' + file.state);
  try {
    var body = JSON.stringify({
      contents: [{ role: 'user', parts: [{ file_data: { mime_type: mime, file_uri: file.uri } }, { text: prompt_(date, headers) }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 65536 }
    });
    var last = '';
    for (var m = 0; m < MODELS.length; m++) {
      var r = UrlFetchApp.fetch(GEMINI + '/v1beta/models/' + MODELS[m] + ':generateContent', {
        method: 'post', contentType: 'application/json', payload: body, muteHttpExceptions: true,
        headers: { 'x-goog-api-key': key }
      });
      if (r.getResponseCode() !== 200) { last = MODELS[m] + ': HTTP ' + r.getResponseCode(); continue; }
      var j = JSON.parse(r.getContentText());
      var parts = (((j.candidates || [{}])[0].content) || {}).parts || [];
      var text = parts.filter(function (x) { return !x.thought; }).map(function (x) { return x.text || ''; }).join('').trim();
      text = text.replace(/^```(?:json)?\s*|\s*```$/g, '');
      try { return JSON.parse(text); } catch (e) { last = MODELS[m] + ': JSON 아님'; }
    }
    throw new Error('Gemini 정리 실패 (' + last + ')');
  } finally {
    UrlFetchApp.fetch(GEMINI + '/v1beta/' + file.name, { method: 'delete', muteHttpExceptions: true, headers: { 'x-goog-api-key': key } });
  }
}

// ---------- GitHub (pm-meetings) ----------

function gh_(method, path, body) {
  var repo = PropertiesService.getScriptProperties().getProperty('GITHUB_REPO') || 'darudari/pm-meetings';
  var r = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/contents/' + path, {
    method: method, muteHttpExceptions: true, contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + prop_('GITHUB_TOKEN'), Accept: 'application/vnd.github+json' },
    payload: body ? JSON.stringify(body) : undefined
  });
  return { code: r.getResponseCode(), json: r.getContentText() ? JSON.parse(r.getContentText()) : {} };
}

function b64_(s) { return Utilities.base64Encode(s, Utilities.Charset.UTF_8); }

function saveMeeting_(date, md) {
  for (var n = 1; n < 20; n++) {
    var name = 'meetings/' + date + (n > 1 ? '-' + n : '') + '.md';
    var r = gh_('put', name, { message: '회의 정리 ' + date, content: b64_(md) });
    if (r.code === 201) return r.json.content.html_url;
    if (r.code !== 422) throw new Error('pm-meetings 저장 실패: HTTP ' + r.code);
  }
  throw new Error('pm-meetings 저장 실패: 같은 날짜 파일이 너무 많음');
}

function addSchedule_(items, date) {
  var cur = gh_('get', 'schedule.json');
  var data = { updated: '', items: [] }, sha;
  if (cur.code === 200) {
    sha = cur.json.sha;
    data = JSON.parse(Utilities.newBlob(Utilities.base64Decode(cur.json.content.replace(/\n/g, ''))).getDataAsString('UTF-8'));
  } else if (cur.code !== 404) {
    throw new Error('일정 읽기 실패: HTTP ' + cur.code);
  }
  var merged = mergeSchedule(data, items, date, Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'));
  if (!merged.added.length) return [];
  var body = { message: '일정 추가 ' + date, content: b64_(JSON.stringify(merged.data, null, 1) + '\n') };
  if (sha) body.sha = sha;
  var r = gh_('put', 'schedule.json', body);
  if (r.code !== 200 && r.code !== 201) throw new Error('일정 저장 실패: HTTP ' + r.code);
  return merged.added;
}

// ---------- 디스코드 ----------

function notify_(kind, text) {
  var p = PropertiesService.getScriptProperties();
  var url = (kind === 'schedule' && p.getProperty('DISCORD_SCHEDULE_WEBHOOK')) || p.getProperty('DISCORD_SUMMARY_WEBHOOK');
  if (!url) return;
  chunks(text, 1900).forEach(function (part) {
    UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
                             payload: JSON.stringify({ content: part, username: AGENT, allowed_mentions: { parse: [] } }) });
  });
}

function prop_(k) {
  var v = PropertiesService.getScriptProperties().getProperty(k);
  if (!v) throw new Error('스크립트 속성 ' + k + ' 이(가) 없어요.');
  return v;
}

// ========== 아래는 순수 함수 (node 테스트 대상: tests/test_meeting_apps_script.py) ==========

function s_(x) { return x == null ? '' : String(x).trim(); }

function secs(v) {
  var parts = s_(v).split(':');
  if (parts.length < 2 || parts.length > 3 || !parts.every(function (p) { return /^\d+$/.test(p); })) return null;
  return parts.reduce(function (n, p) { return n * 60 + Number(p); }, 0);
}

function mmss(n) {
  var pad = function (x) { return (x < 10 ? '0' : '') + x; };
  return n >= 3600 ? Math.floor(n / 3600) + ':' + pad(Math.floor(n / 60) % 60) + ':' + pad(n % 60) : pad(Math.floor(n / 60)) + ':' + pad(n % 60);
}

/** Gemini 결과 → 공개 / 시트로 나누기. 공개 쪽 민감한 줄은 질문 정보 히스토리 시트로 옮긴다. */
function splitResult(result, headers) {
  result = result || {};
  var qHeaders = (headers && headers.question) || [];
  var moved = [];
  var keep = function (text) {
    if (SENSITIVE.test(text)) { moved.push(text); return false; }
    return !!text;
  };
  var title = s_(result.title) || '라운지 회의';
  if (SENSITIVE.test(title)) { moved.push('(회의 제목) ' + title); title = '라운지 회의'; }
  var summary = (result.summary || []).map(s_).filter(keep);
  var decisions = (result.decisions || []).map(s_).filter(keep);
  var todos = (result.todos || []).map(function (t) {
    return typeof t === 'object' && t ? { who: s_(t.who), what: s_(t.what), due: s_(t.due) } : { who: '', what: s_(t), due: '' };
  }).filter(function (t) { return t.what && keep([t.who, t.what, t.due].join(' ').trim()); });
  var schedule = (result.schedule || []).filter(function (s) { return s && typeof s === 'object'; }).map(function (s) {
    return { date: s_(s.date), time: s_(s.time), title: s_(s.title), who: s_(s.who) };
  }).filter(function (s) {
    return /^\d{4}-\d{2}-\d{2}$/.test(s.date) && s.title && keep([s.date, s.time, s.title, s.who].join(' '));
  });
  var timeUse = (result.time_use || []).map(function (g) {
    var a = secs(g && g.start), b = secs(g && g.end);
    if (a == null || b == null || b <= a) return null;
    var kind = KINDS.indexOf(s_(g.kind)) >= 0 ? s_(g.kind) : '잡담';
    var note = s_(g.note);
    return { start: a, end: b, kind: kind, note: SENSITIVE.test(note) ? '(비공개 이야기)' : note };
  }).filter(Boolean);
  var tips = (result.time_tips || []).map(s_).filter(function (x) { return x && !SENSITIVE.test(x); });
  var rows = function (list) {
    return (list || []).filter(function (r) { return r && typeof r === 'object'; }).map(function (r) {
      var o = {}; Object.keys(r).forEach(function (k) { var v = s_(r[k]); if (v && v !== '...') o[k] = v; }); return o;
    }).filter(function (o) { return Object.keys(o).length; });
  };
  var question = rows(result.question);
  // 공개에서 빠진 민감한 줄도 버리지 않고 질문 정보 히스토리 시트에 남긴다 (내용을 넣을 열: 마지막 열)
  if (moved.length && qHeaders.length) {
    var o = {}; o[qHeaders[qHeaders.length - 1]] = moved.join('\n'); question.push(o);
  }
  return { title: title, summary: summary, decisions: decisions, todos: todos, schedule: schedule,
           time_use: timeUse, time_tips: tips, company: rows(result.company), question: question };
}

function timeReport(p) {
  var segs = p.time_use;
  if (!segs.length) return null;
  var lo = Math.min.apply(null, segs.map(function (s) { return s.start; }));
  var hi = Math.max.apply(null, segs.map(function (s) { return s.end; }));
  var total = hi - lo, by = {};
  segs.forEach(function (s) { by[s.kind] = (by[s.kind] || 0) + s.end - s.start; });
  var waste = segs.filter(function (s) { return s.kind !== '본론' && s.end - s.start >= 60; })
    .sort(function (a, b) { return (b.end - b.start) - (a.end - a.start); }).slice(0, 5)
    .sort(function (a, b) { return a.start - b.start; })
    .map(function (s) {
      return mmss(s.start) + '~' + mmss(s.end) + ' ' + s.kind + ' ' + Math.round((s.end - s.start) / 60) + '분' + (s.note ? ': ' + s.note : '');
    });
  var byMin = KINDS.filter(function (k) { return by[k]; }).map(function (k) { return k + ' ' + Math.round(by[k] / 60) + '분'; });
  return { totalMin: Math.round(total / 60), focusPct: total ? Math.round(100 * (by['본론'] || 0) / total) : 0,
           byMin: byMin, waste: waste, tips: p.time_tips };
}

function bullets(items) { return items.length ? items.map(function (x) { return '- ' + x; }).join('\n') : '- (없음)'; }
function todoLine(t) { return (t.who ? '**' + t.who + '** ' : '') + t.what + (t.due ? ' (~' + t.due + ')' : ''); }
function schedLine(s) { return s.date + (s.time ? ' ' + s.time : '') + ' ' + s.title + (s.who ? ' · ' + s.who : ''); }

function timeLines(tr) {
  if (!tr) return ['- (시간 정보 없음)'];
  var out = ['- 총 ' + tr.totalMin + '분 중 본론 ' + tr.focusPct + '% (' + tr.byMin.join(', ') + ')'];
  tr.waste.forEach(function (w) { out.push('- 아까운 구간 ' + w); });
  tr.tips.forEach(function (t) { out.push('- 제안: ' + t); });
  return out;
}

function meetingMarkdown(date, p) {
  return ['# ' + date + ' ' + p.title, '',
    '## 요약', bullets(p.summary), '',
    '## 정한 것', bullets(p.decisions), '',
    '## 할 일', bullets(p.todos.map(todoLine)), '',
    '## 일정', bullets(p.schedule.map(schedLine)), '',
    '## 회의 시간 점검', timeLines(timeReport(p)).join('\n'), '',
    '_자동 정리. 녹취록과 채용·면접 이야기는 드라이브에만 있어요._', ''].join('\n');
}

function discordSummary(date, p, link) {
  var lines = ['📝 **' + date + ' 라운지 회의 정리: ' + p.title + '**', '', '**요약**', bullets(p.summary)];
  if (p.decisions.length) lines.push('', '**정한 것**', bullets(p.decisions));
  if (p.todos.length) lines.push('', '**할 일**', bullets(p.todos.map(todoLine)));
  lines.push('', '**회의 시간 점검**');
  lines = lines.concat(timeLines(timeReport(p)));
  if (link) lines.push('', '자세히: ' + link);
  return lines.join('\n');
}

function discordSchedule(date, items) {
  return ['📅 **' + date + ' 회의에서 잡힌 일정**', bullets(items.map(schedLine)),
          '전체 일정: https://darudari.github.io/tfd-pm-workspace/schedule.html'].join('\n');
}

function mergeSchedule(data, items, date, now) {
  data = data && data.items ? data : { updated: '', items: [] };
  var seen = {};
  data.items.forEach(function (r) { seen[r.date + '|' + r.title] = 1; });
  var added = items.filter(function (s) { return !seen[s.date + '|' + s.title]; })
    .map(function (s) { return { date: s.date, time: s.time, title: s.title, who: s.who, meeting: date }; });
  var all = data.items.concat(added).sort(function (a, b) {
    return (a.date + (a.time || '')) < (b.date + (b.time || '')) ? -1 : 1;
  });
  return { added: added, data: { updated: now, items: all } };
}

function chunks(text, limit) {
  var out = [], cur = '';
  text.split('\n').forEach(function (line) {
    while (line.length > limit) { if (cur) { out.push(cur); cur = ''; } out.push(line.slice(0, limit)); line = line.slice(limit); }
    if (cur && cur.length + line.length + 1 > limit) { out.push(cur); cur = ''; }
    cur = cur ? cur + '\n' + line : line;
  });
  if (cur) out.push(cur);
  return out;
}

if (typeof module !== 'undefined') {
  module.exports = { splitResult: splitResult, timeReport: timeReport, meetingMarkdown: meetingMarkdown,
                     discordSummary: discordSummary, mergeSchedule: mergeSchedule, chunks: chunks, secs: secs };
}
