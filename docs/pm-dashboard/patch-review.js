// 날짜는 모두 한국 시간 달력일. 패치 당일은 전후 양쪽에서 제외한다.
const DAY = 86400000;
const stamp = d => Date.parse(d + 'T00:00:00Z');
const valid = d => typeof d === 'string' && Number.isFinite(stamp(d))
  && new Date(stamp(d)).toISOString().slice(0, 10) === d;

export function patchReview(patch, today, collected, daily) {
  if (!valid(patch) || !valid(today) || patch > today) return null;
  const date = i => new Date(stamp(patch) + i * DAY).toISOString().slice(0, 10);
  const age = (stamp(today) - stamp(patch)) / DAY;
  const asOf = valid(collected) && collected <= today ? collected : null;
  const days = new Map();
  for (const row of daily || []) {
    if (!Array.isArray(row)) continue;
    const [d, yes, no] = row;
    if ([yes,no].every(n => Number.isInteger(n) && n >= 0)) days.set(d, [yes, no]);
  }
  function period(start, end) {
    const from = date(start), due = date(end);
    const result = {from, due, through:null, count:0, neg:0, rate:null};
    if (from > today) return {...result, state:'future'};
    if (!asOf || asOf < from) return {...result, state:'waiting'};
    const through = asOf < due ? asOf : due;
    for (let i = start; i <= end && date(i) <= through; i++) {
      const row = days.get(date(i));
      if (!row) return {...result, state:'missing', count:0, neg:0};
      result.count += row[0] + row[1];
      result.neg += row[1];
    }
    result.through = through;
    if (result.count) result.rate = (100 * result.neg / result.count).toFixed(1);
    // 검토 당일도 다음 날 수집 전까지는 잠정치다.
    result.state = asOf > due ? 'closed' : asOf < today ? 'delayed' : 'open';
    return result;
  }
  return {age, before:period(-14,-1), week:period(1,7), fortnight:period(1,14)};
}
