/**
 * 라운지 회의 녹음 자동 정리 (구글 Apps Script, 스터디 공유 드라이브 주인 계정에서 실행)
 *
 * 하는 일
 *  0. `회의 녹음 링크` 폼(지민 계정 로그인)에 붙여넣은 Craig 링크를 바로 받아, Craig 다운로드 페이지와 같은 방식으로
 *     사람별 녹음 파일(zip)을 만들어 받아 `회의 녹음` 폴더에 넣는다 (무료 Craig로 충분).
 *     (디스코드 채널을 봇으로 읽는 방식은 디스코드가 구글 서버 요청을 막아서 쓰지 않는다.)
 *  1. (5분마다, 새 녹음이 있을 때만 Gemini 호출) `회의 녹음` 폴더의 새 녹음을 Gemini로 녹취·정리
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
 *  (선택) CRAIG_FORM_EMAILS  폼에 링크를 낼 수 있는 메일 추가 (쉼표로, 기본은 스크립트 주인만)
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
var MIME = { mp3: 'audio/mp3', m4a: 'audio/aac', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', wav: 'audio/wav', zip: 'zip' };
var CRAIG_FORM = '회의 녹음 링크';
var CRAIG_FORM_ITEM = 'Craig 링크';
var CRAIG_FORMAT = 'opus'; // 무료로 받을 수 있는 가장 작은 형식 (사람별 파일 zip)
var MAX_BYTES = 48 * 1024 * 1024;
// 공개로 나가는 글에 이런 말이 있으면 빼고 시트로만 보낸다 (Gemini 분류를 한 번 더 거르는 안전장치)
var SENSITIVE = /면접|채용|합격|불합격|서류\s?전형|자소서|자기소개서|포트폴리오|연봉|처우|오퍼|이직|퇴사|경력|레퍼런스\s?체크|코테|코딩\s?테스트|인적성|헤드헌|리크루터|지원서|지원했|지원하|공고|입사/;

// ---------- 처음 한 번 실행 ----------

function setup() {
  var p = PropertiesService.getScriptProperties();
  var missing = ['GEMINI_API_KEY', 'DISCORD_SUMMARY_WEBHOOK', 'GITHUB_TOKEN'].filter(function (k) { return !p.getProperty(k); });
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var h = t.getHandlerFunction();
    if (h === 'run' || h === 'craigPoll' || h === 'craigOnForm') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('run').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('craigPoll').timeBased().everyMinutes(5).create();
  var folder = recordingFolders_();
  sheet_('company');
  sheet_('question');
  Logger.log('준비 완료. 녹음 폴더: ' + folder.inbox.getUrl());
  if (missing.length) Logger.log('아직 없는 스크립트 속성: ' + missing.join(', '));
  var form = craigForm_();
  ScriptApp.newTrigger('craigOnForm').forForm(form).onFormSubmit().create();
  Logger.log('Craig 링크 폼: ' + form.getPublishedUrl());
}

// ---------- Craig 링크 폼 ----------
// 디스코드는 구글 서버에서 오는 봇 요청(채널 읽기·반응)을 막는다 (internal network error 40333).
// 그래서 링크는 구글 폼으로 받는다. 폼에 내면 바로 실행된다.

function craigForm_() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('CRAIG_FORM_ID');
  if (id) { try { return FormApp.openById(id); } catch (e) {} }
  var f = FormApp.create(CRAIG_FORM);
  f.setDescription('회의가 끝나고 Craig가 DM으로 보낸 링크를 붙여넣으면 회의록 정리가 바로 시작돼요.');
  try { f.setEmailCollectionType(FormApp.EmailCollectionType.VERIFIED); } catch (err) { f.setCollectEmail(true); }
  f.setLimitOneResponsePerUser(false);
  f.setConfirmationMessage('받았어요. 녹음 파일이 준비되면 정리해서 디스코드에 올릴게요 (보통 10~20분).');
  f.addParagraphTextItem().setTitle(CRAIG_FORM_ITEM).setRequired(true);
  try { DriveApp.getFileById(f.getId()).moveTo(recordingFolders_().inbox.getParents().next()); } catch (e) {}
  p.setProperty('CRAIG_FORM_ID', f.getId());
  return f;
}

// 폼 제출 → 링크를 기록하고 Craig 파일 만들기를 바로 시작
function craigOnForm(e) {
  var r = e && e.response;
  if (!r) return;
  var mail = String(r.getRespondentEmail ? r.getRespondentEmail() : '').toLowerCase();
  var allowed = [Session.getEffectiveUser().getEmail()].concat(
    String(PropertiesService.getScriptProperties().getProperty('CRAIG_FORM_EMAILS') || '').split(','))
    .map(function (x) { return String(x).trim().toLowerCase(); }).filter(String);
  if (allowed.indexOf(mail) < 0) return; // 지민(관리자) 계정만
  var text = r.getItemResponses().map(function (x) { return String(x.getResponse()); }).join(' ');
  var link = parseCraigLink(text);
  if (!link) { notify_('schedule', '회의 녹음 링크 폼에 Craig 링크가 아닌 값이 들어왔어요. 링크를 다시 붙여넣어 주세요.'); return; }
  craigAdd_('form-' + r.getId(), link);
  craigPoll();
}

function craigAdd_(sid, link) {
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var state = JSON.parse(props.getProperty('CRAIG_STATE') || '{}');
    var dup = Object.keys(state).some(function (k) { return state[k].id === link.id; });
    if (!dup) state[sid] = { host: link.host, id: link.id, key: link.key, stage: 'new', tries: 0, at: Date.now() };
    props.setProperty('CRAIG_STATE', JSON.stringify(state));
  } finally {
    lock.releaseLock();
  }
}

// ---------- 5분마다 실행 ----------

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
        notify_('summary', '⚠️ 녹음 파일이 48MB를 넘어서 정리하지 못했어요. 회의를 짧게 나눠 녹음해 주세요.');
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
  var result = transcribe_(audioTracks_(file.getBlob(), mime), date, headers);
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
  // 할 일 → 스터디 관리 시트 일감 탭 (study_board.gs, 담당은 닉네임으로)
  try { if (typeof studyAddTodos_ === 'function') studyAddTodos_(p.todos, date); } catch (e) { Logger.log('일감 추가 실패: ' + e); }
  // 회의 정리 → 노션 회의록 DB (notion_tasks.gs. 요약·정한 것·할 일만, 채용·면접 칸은 안 보냄)
  try { if (typeof notionMeeting_ === 'function') notionMeeting_(date, p, link); } catch (e) { Logger.log('노션 회의록 실패: ' + e); }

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

/** zip(Craig 사람별 파일)이면 풀어서 트랙 목록으로, 아니면 파일 하나를 트랙 하나로. */
function audioTracks_(blob, mime) {
  if (mime !== 'zip') return [{ blob: blob, mime: mime, label: '' }];
  return Utilities.unzip(blob).map(function (b) {
    var name = b.getName().split('/').pop();
    var ext = (name.split('.').pop() || '').toLowerCase();
    if (!MIME[ext] || ext === 'zip') return null;
    return { blob: b, mime: MIME[ext], label: trackLabel(name) };
  }).filter(Boolean);
}

function geminiUpload_(key, t) {
  var bytes = t.blob.getBytes();
  var start = UrlFetchApp.fetch(GEMINI + '/upload/v1beta/files', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-goog-api-key': key, 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
               'X-Goog-Upload-Header-Content-Length': String(bytes.length), 'X-Goog-Upload-Header-Content-Type': t.mime },
    payload: JSON.stringify({ file: { display_name: 'meeting' } })
  });
  var h = start.getAllHeaders();
  var uploadUrl = h['x-goog-upload-url'] || h['X-Goog-Upload-URL'];
  if (!uploadUrl) throw new Error('Gemini 업로드 시작 실패: HTTP ' + start.getResponseCode());
  var file = JSON.parse(UrlFetchApp.fetch(uploadUrl, {
    method: 'post', payload: bytes, contentType: t.mime,
    headers: { 'x-goog-api-key': key, 'X-Goog-Upload-Command': 'upload, finalize', 'X-Goog-Upload-Offset': '0' }
  }).getContentText()).file;
  for (var i = 0; i < 30 && file.state === 'PROCESSING'; i++) {
    Utilities.sleep(4000);
    file = JSON.parse(UrlFetchApp.fetch(GEMINI + '/v1beta/' + file.name, { headers: { 'x-goog-api-key': key } }).getContentText());
  }
  if (file.state !== 'ACTIVE') throw new Error('Gemini 녹음 처리 실패: ' + file.state);
  return file;
}

function transcribe_(tracks, date, headers) {
  if (!tracks.length) throw new Error('녹음 안에 소리 파일이 없어요');
  var key = prop_('GEMINI_API_KEY');
  var files = [];
  try {
    var parts = [];
    tracks.forEach(function (t) {
      var f = geminiUpload_(key, t);
      files.push(f);
      if (t.label) parts.push({ text: '다음 트랙의 화자: ' + t.label });
      parts.push({ file_data: { mime_type: t.mime, file_uri: f.uri } });
    });
    var intro = tracks.length > 1
      ? '아래는 한 회의를 사람별로 따로 녹음한 트랙들이다. 모든 트랙은 같은 시각에 시작하니 시간을 맞춰 합쳐 듣고, 녹취록 화자는 트랙의 화자 이름을 쓴다.\n'
      : '';
    parts.push({ text: intro + prompt_(date, headers) });
    var body = JSON.stringify({
      contents: [{ role: 'user', parts: parts }],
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
      var out = (((j.candidates || [{}])[0].content) || {}).parts || [];
      var text = out.filter(function (x) { return !x.thought; }).map(function (x) { return x.text || ''; }).join('').trim();
      text = text.replace(/^```(?:json)?\s*|\s*```$/g, '');
      try { return JSON.parse(text); } catch (e) { last = MODELS[m] + ': JSON 아님'; }
    }
    throw new Error('Gemini 정리 실패 (' + last + ')');
  } finally {
    files.forEach(function (f) {
      UrlFetchApp.fetch(GEMINI + '/v1beta/' + f.name, { method: 'delete', muteHttpExceptions: true, headers: { 'x-goog-api-key': key } });
    });
  }
}

// ---------- Craig 링크 → 드라이브 (5분마다 + 폼 제출 즉시) ----------

function craigPoll() {
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var state = JSON.parse(props.getProperty('CRAIG_STATE') || '{}');
    var f = null;
    Object.keys(state).forEach(function (sid) {
      var s = state[sid];
      if (s.stage === 'done' || s.stage === 'failed') return;
      try {
        f = f || recordingFolders_();
        craigStep_(s, f);
      } catch (e) {
        s.tries++;
        s.err = String(e.message || e).slice(0, 200);
        if (s.tries >= 6) s.stage = 'failed';
      }
      if (s.stage === 'done') notify_('schedule', '회의 녹음 파일을 받았어요. 정리해서 곧 올릴게요.');
      if (s.stage === 'failed') notify_('schedule', '회의 녹음 링크를 받지 못했어요 (' + (s.err || '알 수 없는 이유') + '). 링크가 7일이 지났거나 잘못됐는지 확인해 주세요.');
    });
    // 30일 지난 기록은 지운다
    Object.keys(state).forEach(function (sid) { if (Date.now() - state[sid].at > 30 * 864e5) delete state[sid]; });
    props.setProperty('CRAIG_STATE', JSON.stringify(state));
  } finally {
    lock.releaseLock();
  }
}

function craigStep_(s, f) {
  var base = 'https://' + s.host + '/api/v1/recordings/' + s.id;
  var q = '?key=' + encodeURIComponent(s.key);
  if (s.stage === 'new') {
    var info = craigApi_('get', base + q);
    s.date = info && info.recording && info.recording.startTime
      ? Utilities.formatDate(new Date(info.recording.startTime), 'Asia/Seoul', 'yyyy-MM-dd') : '';
    var r = UrlFetchApp.fetch(base + '/job' + q, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({ type: 'recording', options: { container: 'zip', format: CRAIG_FORMAT } })
    });
    if (r.getResponseCode() !== 200 && r.getContentText().indexOf('JOB_ALREADY_EXISTS') < 0) {
      throw new Error('Craig 파일 만들기 요청 실패: HTTP ' + r.getResponseCode());
    }
    s.stage = 'cooking';
    return;
  }
  if (s.stage === 'cooking') {
    var job = (craigApi_('get', base + '/job' + q) || {}).job;
    if (!job) { s.stage = 'new'; return; }
    if (job.status === 'error' || job.status === 'cancelled') { s.stage = 'new'; throw new Error('Craig 파일 만들기 실패'); }
    if (job.status !== 'complete' || !job.outputFileName) return; // 아직 만드는 중
    if (job.outputSize && job.outputSize > MAX_BYTES) { s.stage = 'failed'; s.err = '녹음이 너무 커요 (48MB 초과)'; return; }
    var dl = UrlFetchApp.fetch('https://' + s.host + '/dl/' + encodeURIComponent(job.outputFileName), { muteHttpExceptions: true });
    if (dl.getResponseCode() !== 200) throw new Error('Craig 다운로드 실패: HTTP ' + dl.getResponseCode());
    var name = (s.date || Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd')) + ' craig-' + s.id + '.zip';
    f.inbox.createFile(dl.getBlob().setName(name));
    s.stage = 'done';
  }
}

function craigApi_(method, url) {
  var r = UrlFetchApp.fetch(url, { method: method, muteHttpExceptions: true });
  if (r.getResponseCode() === 404) throw new Error('녹음이 없어요 (7일 지남?)');
  if (r.getResponseCode() === 401) throw new Error('링크의 key가 맞지 않아요');
  if (r.getResponseCode() !== 200) throw new Error('Craig 응답 HTTP ' + r.getResponseCode());
  return JSON.parse(r.getContentText());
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

/** 'https://craig.horse/rec/ABC?key=XYZ&delete=...' → {host, id, key}. 삭제 키는 버린다. */
function parseCraigLink(text) {
  var m = String(text || '').match(/https?:\/\/([\w.-]+)\/rec\/([A-Za-z0-9_-]+)\?(?:[^\s>]*&)?key=([A-Za-z0-9_-]+)/);
  if (!m || !/(^|\.)craig\.(horse|chat)$/.test(m[1])) return null; // Craig 주소만
  return { host: m[1], id: m[2], key: m[3] };
}

/** Craig zip 안의 '1-jimin_0.opus' 같은 파일 이름 → 화자 이름 'jimin' */
function trackLabel(name) {
  return String(name).replace(/\.[^.]+$/, '').replace(/^\d+-/, '').replace(/_\d+$/, '');
}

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
          '전체 일정: <https://darudari.github.io/tfd-pm-workspace/?tab=study#me>'].join('\n');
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
                     discordSummary: discordSummary, mergeSchedule: mergeSchedule, chunks: chunks, secs: secs,
                     parseCraigLink: parseCraigLink, trackLabel: trackLabel };
}
