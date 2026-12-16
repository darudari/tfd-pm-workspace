"""리뷰를 사람이 직접 분류하는 화면을 만든다.

사용법:  python scripts/make_label_page.py a     (b 묶음은 b)

eval/set_a.csv 와 eval/GUIDE.md 의 주제 표를 읽어 eval/label_a.html 을 만든다.
번역(eval/set_a_ko.json)이 있으면 함께 보여준다. AI 분류 결과는 넣지 않는다.
"""

import csv
import json
import re
import sys

from review_window import ROOT

EVAL = ROOT / "eval"


def topics():
    text = (EVAL / "GUIDE.md").read_text(encoding="utf-8")
    return re.findall(r"^\| (\d) \| (.+?) \| (.+?) \|$", text, re.M)


PAGE = """<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>리뷰 분류 __SET__</title><style>
*{box-sizing:border-box}body{max-width:860px;margin:0 auto;padding:24px;font:16px/1.6 "Malgun Gothic",sans-serif;color:#111;background:#fff}
header{display:flex;justify-content:space-between;align-items:center;gap:12px}h1{font-size:20px;margin:0}
.bar{height:8px;background:#e5e7eb;border-radius:4px;margin:12px 0}.bar i{display:block;height:100%;background:#102f57;border-radius:4px}
.meta{color:#4b5563;font-size:14px}.text{border:1px solid #d1d5db;border-radius:8px;padding:16px;margin:8px 0 16px;max-height:320px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}
.ko{background:#f3f4f6}button{font:inherit;cursor:pointer;border:1px solid #9ca3af;border-radius:8px;background:#fff;padding:8px 12px}
button:focus-visible{outline:3px solid #c2410c}.t{display:block;width:100%;text-align:left;margin:6px 0}.t small{color:#4b5563}
.on{background:#102f57;color:#fff;border-color:#102f57}.on small{color:#dbeafe}.sub{display:flex;flex-wrap:wrap;gap:6px}
nav{display:flex;gap:8px;margin:20px 0;flex-wrap:wrap}h2{font-size:16px;margin:18px 0 6px}.save{background:#c2410c;color:#fff;border-color:#c2410c}
</style></head><body>
<header><h1>비추천 리뷰 분류 · 묶음 __SET__</h1><span id="count"></span></header><div class="bar"><i id="bar"></i></div>
<div class="meta" id="meta"></div><div class="text" id="text"></div><div id="koBox"><div class="meta">AI 번역 (참고용)</div><div class="text ko" id="ko"></div></div>
<h2>주된 주제 1개 (숫자 키 1~6)</h2><div id="main"></div><h2>보조 주제 (있을 때만)</h2><div class="sub" id="second"></div>
<nav><button id="prev">← 이전</button><button id="next">다음 →</button><button id="todo">안 한 것으로 가기</button><button class="save" id="save">결과 파일 저장</button></nav>
<p class="meta">고르면 이 브라우저에 자동 저장됩니다. 50건을 마치면 "결과 파일 저장"을 누르세요. 내려받은 <b>human_labels___SET__.csv</b>를 프로젝트의 eval 폴더에 넣으면 됩니다. 채점 전에는 eval/ai_labels_*.csv를 열지 마세요.</p>
<script>
const R=__ROWS__,T=__TOPICS__,KEY='tfd-label-__SET__';let A={},i=0;
try{A=JSON.parse(localStorage.getItem(KEY))||{}}catch(e){document.body.prepend('⚠ 여기서는 자동 저장이 안 됩니다. 이 파일을 Chrome에서 여세요.')}
const $=id=>document.getElementById(id),done=()=>R.filter(r=>A[r.review_id]?.main).length;
function set(k,v){const a=A[R[i].review_id]??={};a[k]=a[k]===v?'':v;if(a.second===a.main)a.second='';
 try{localStorage.setItem(KEY,JSON.stringify(A))}catch(e){}draw()}
function go(n){i=Math.max(0,Math.min(R.length-1,n));draw();scrollTo(0,0);$('text').scrollTop=$('ko').scrollTop=0}
function draw(){const r=R[i],a=A[r.review_id]||{};$('count').textContent=`${done()} / ${R.length}건 완료`;$('bar').style.width=100*done()/R.length+'%';
 $('meta').textContent=`${r.no}번 · ${r.date} · 플레이 ${r.playtime_h}시간`;$('text').textContent=r.review;$('koBox').hidden=!r.ko;$('ko').textContent=r.ko||'';
 $('main').replaceChildren(...T.map(([n,t,d])=>btn('t'+(a.main===t?' on':''),`${n}. ${t}`,d,()=>set('main',t))));
 $('second').replaceChildren(...T.filter(x=>x[1]!==a.main).map(([n,t])=>btn(a.second===t?'on':'',t,'',()=>set('second',t))))}
function btn(c,t,d,f){const b=document.createElement('button');b.className=c;b.textContent=t;if(d){const s=document.createElement('small');s.textContent=' – '+d;b.append(s)}b.onclick=f;return b}
$('prev').onclick=()=>go(i-1);$('next').onclick=()=>go(i+1);
$('todo').onclick=()=>{const n=R.findIndex(r=>!A[r.review_id]?.main);n<0?go(i):go(n)};
$('save').onclick=()=>{const csv='\\ufeffreview_id,main,second\\r\\n'+R.map(r=>{const a=A[r.review_id]||{};return[r.review_id,a.main||'',a.second||''].join()}).join('\\r\\n');
 const l=document.createElement('a');l.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));l.download='human_labels___SET__.csv';l.click()};
onkeydown=e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;if(e.key==='ArrowRight')go(i+1);else if(e.key==='ArrowLeft')go(i-1);else if(T[e.key-1])set('main',T[e.key-1][1])};
draw();
</script></body></html>
"""


def main():
    s = sys.argv[1] if len(sys.argv) > 1 else ""
    if s not in ("a", "b"):
        print(__doc__)
        return 1
    with (EVAL / f"set_{s}.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    ko_path = EVAL / f"set_{s}_ko.json"
    ko = json.loads(ko_path.read_text(encoding="utf-8")) if ko_path.exists() else {}
    for r in rows:
        r["review"] = re.sub(r"\[/?(b|i|u|h\d|list|\*)\]", "", r["review"])
        r["ko"] = ko.get(r["no"], "")
    dump = lambda x: json.dumps(x, ensure_ascii=False).replace("<", "\\u003c")
    html = PAGE.replace("__SET__", s).replace("__TOPICS__", dump(topics())).replace("__ROWS__", dump(rows))
    (EVAL / f"label_{s}.html").write_text(html, encoding="utf-8")
    print(f"eval/label_{s}.html: {len(rows)}건, 번역 {len(ko)}건")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
