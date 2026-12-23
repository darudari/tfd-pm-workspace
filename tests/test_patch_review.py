"""홈 타임라인이 패치 당일을 제외하고 완료된 기간과 중간 집계를 구분하는지 확인한다."""
import shutil
import subprocess
from pathlib import Path

import pytest


@pytest.mark.skipif(not shutil.which("node"), reason="node 없음")
def test_patch_review_windows():
    src = Path(__file__).resolve().parents[1] / "docs/pm-dashboard/patch-review.js"
    subprocess.run(["node", "--input-type=module"], check=True,
                   input=src.read_text(encoding="utf-8") + """
import assert from 'node:assert/strict';
const patch='2026-12-17';
const date=n=>new Date(Date.parse(patch)+n*86400000).toISOString().slice(0,10);
const daily=Array.from({length:29},(_,i)=>[date(i-14),3,1]);
daily[14]=[patch,0,1000];
const get=(n,collected=n,rows=daily)=>patchReview(patch,date(n),date(collected),rows);
assert.equal(get(-1),null);
assert.equal(get(0).week.state,'future');
const mid=get(6);
assert.equal(mid.age,6);
assert.equal(mid.before.count,56);
assert.equal(mid.week.count,24);
assert.equal(mid.week.rate,'25.0');
assert.equal(mid.week.due,'2026-12-24');
assert.equal(mid.fortnight.due,'2026-12-31');
assert.equal(get(7).week.state,'open');
assert.equal(get(8).week.state,'closed');
assert.equal(get(8).week.count,28);
assert.equal(get(14).fortnight.state,'open');
assert.equal(get(15).fortnight.state,'closed');
assert.equal(get(15).fortnight.count,56);
assert.equal(get(15,6).week.state,'delayed');
assert.equal(get(15,6).week.through,date(6));
assert.equal(get(6,6,[]).week.state,'missing');
assert.equal(get(6,6,daily.map(([d])=>[d,0,0])).week.rate,null);
assert.equal(get(6,6,daily.map(([d])=>[d,2,0])).week.rate,'0.0');
assert.equal(patchReview(patch,date(6),null,daily).week.state,'waiting');
assert.equal(patchReview('2026-12-28','2027-01-02',null,[]).week.due,'2027-01-04');
""", text=True)
