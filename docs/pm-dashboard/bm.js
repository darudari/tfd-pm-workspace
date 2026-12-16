// 사업 대시보드: 지금 파는 상품 · BM 일정 · 매출 신호
// 출처: Steam 공식 공지 'Update 1.4.11'(12/10), '12.10 Event Info', '12/7 개발자 라이브 요약', 'Patch 1.4.12 Schedule'(12/15),
//       넥슨 2026년 3분기 IR 자료(11/10), Steam 주간 판매 순위(자체 수집), Steam 리뷰(자체 수집).
(()=>{
const $=id=>document.getElementById(id),U=$('bbm');if(!U)return;
const D=JSON.parse($('biz-data').textContent),W=D.warroom||{},O=W.ops||{},KM=W.kind_median||{};
const E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const pay=(O.pay||[]).slice(-1)[0],pass=KM['패스'];
U.append(E('h3','lh3big','지금 파는 상품 · BM 일정'));
const g=E('div','lkg');
[['판매 중 한정 상품','13종','번들 4 · 스킨 6 · 꾸미기 3 · 전부 외형 상품','kgood'],
 ['첫눈 축제 번들 판매 기간','5주','12/10 ~ 1/14 · 연말·신년을 통째로','kgood'],
 ['묶음 구매 유도','1,000 칼리버','스킨 컬렉션 3개 완성 시 할인 쿠폰 · 1/13까지','kgood'],
 ['다음 상품 · 윈터 패스','12/17',pass?'패스 출시 달 동접 중앙값 +'+pass.median+'% ('+pass.n+'회)':'1.4.12와 함께 오픈','kgood']]
 .forEach(([a,b,c,k])=>{const x=E('div','lk1');x.append(E('p','lkl',a),E('p','lkv2',b),E('p','lkm '+k,c));g.append(x)});U.append(g);
const cal=E('div','bmcal');
[['12/10','첫눈 축제 번들·스킨 판매 시작'],['12/17','윈터 패스 오픈 (1.4.12)'],['1/13','누적 구매 이벤트 끝'],['1/14','첫눈 축제 번들 판매 끝'],['1/27','49일 출석 이벤트 끝']]
 .forEach(([d,t])=>{const c=E('div','bmc');c.append(E('b',null,d),E('span',null,t));cal.append(c)});U.append(cal);
const sig=E('div','luan');sig.append(E('p','lut','매출 신호 (공개 데이터)'));
[['넥슨 3분기 IR','일본 지역 매출 전년 대비 감소 게임으로 언급 · 금액 비공개'],
 ['공개 안 됨','매출액 · DAU · ARPPU · ARPDAU (넥슨이 게임별로 공개하지 않음)']]
 .forEach(([a,b])=>{const p=E('p','lins');p.append(E('b',null,a),E('span',null,b));sig.append(p)});U.append(sig);
const v=$('view-bm');
function route(){const on=location.hash==='#bm';v.hidden=!on;$('tab-bm').setAttribute('aria-current',on?'page':'false');
 if(on){document.querySelectorAll('main > section').forEach(s=>{if(s!==v)s.hidden=true});document.querySelectorAll('nav.side a[id^="tab-"]').forEach(a=>{if(a.id!=='tab-bm')a.setAttribute('aria-current','false')})}}
addEventListener('hashchange',()=>setTimeout(route,5));setTimeout(route,5);
})();
