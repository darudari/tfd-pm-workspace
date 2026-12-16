# 외부 집계 (손으로 옮긴 값)

Steam API는 '지금 동접'만 주기 때문에 과거 월별 동접은 외부 집계 사이트 값을 옮겨 적었다. 자동 수집 값이 아니다.

| 파일 | 출처 | 기준일 |
|---|---|---|
| tfd_ccu_monthly.csv | 2026-01까지 steambase.io/apps/2074920, 2026-02부터 tracker.gg/population/steam/2074920 | 2026-12-16 |
| rival_ccu_monthly.csv, rival_ccu_last30.csv | tracker.gg/population/steam/<appid> | 2026-12-16 |
| nexon_ir_notes.csv | 넥슨 분기 실적 기사 (각 행에 링크). TFD 단독 매출액은 공개되지 않는다 | 2026-12-16 |

두 사이트의 2026-02 TFD 값은 약 6% 다르다(6,746 vs 6,335). 12/11부터는 data/steam/daily_summary.csv 에 직접 모은다.
