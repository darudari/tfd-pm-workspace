"""API 키 없이 돌려 보는 가상 방송 2개 (같은 신작 게임을 다른 방송인이 플레이). 시간을 빨리 감아 재생한다."""
import asyncio
import random
import time

NORMAL = ["이번 판 가보자", "아이템 뭐 샀어요?", "브금 좋다", "보스 언제 나와요?", "컨트롤 좋네", "그래픽 진짜 예쁘다",
          "이거 스팀에 있어요?", "어디로 가요?", "맵 넓네", "캐릭터 디자인 좋다", "타격감 괜찮네"]
HYPE = ["ㅋㅋㅋㅋㅋ", "와 미쳤다", "대박 ㄷㄷㄷ", "클립 따라", "보스 연출 레전드", "이 게임 사고싶다", "와 컷신 소름", "갓겜 확정"]
BUG = ["버그 뭐임", "또 튕겼네", "최적화 너무 안 좋다", "렉 심하다", "프레임 떨어지네", "이거 버그 아님?", "출시 전에 고쳐야겠다"]
PAY = ["이거 가챠 있음?", "과금 심해요?", "가격 얼마예요", "패스 비싸네", "현질 유도 좀 있네"]
HARD = ["난이도 빡세다", "또 죽었네 ㅋㅋ", "너무 어렵다", "이거 하드모드임?", "보스 개사기네"]

# (가상 초, 시청자 배율, 분당 채팅, 채팅 풀)
SCRIPTS = {
    "A": [(420, 1.0, 14, NORMAL), (180, 1.18, 55, HYPE), (300, 1.12, 16, NORMAL + PAY),
          (240, 0.95, 24, BUG), (300, 1.0, 12, NORMAL + HARD)],
    "B": [(300, 1.0, 8, NORMAL), (360, 0.98, 12, HARD + NORMAL), (240, 0.85, 3, NORMAL[:4]),
          (240, 1.05, 30, HYPE + HARD), (300, 1.0, 9, NORMAL + PAY)],
}
META = {"A": ("[데모] 신작 '크로노 폴른' 첫 플레이!! 보스까지 간다", "데모 채널 A", 1800),
        "B": ("[데모] 크로노 폴른 하드모드 도전", "데모 채널 B", 600)}


class DemoClock:
    def __init__(self, speed):
        self.speed, self.t0 = speed, time.time()

    def __call__(self):
        return self.t0 + (time.time() - self.t0) * self.speed


def _poisson(rng, lam):
    n, t = 0, rng.expovariate(1.0)
    while t < lam:
        n, t = n + 1, t + rng.expovariate(1.0)
    return n


class DemoCollector:
    units_used = 0

    def __init__(self, stores, clock, tick=0.5):
        self.stores, self.clock, self.tick = stores, clock, tick

    async def init(self):
        for key, st in zip("AB", self.stores):
            title, ch, _ = META[key]
            st.set_meta(title=title, channel=ch, status="라이브", start_ts=self.clock() - 60)

    async def _one(self, key, st, seed):
        rng = random.Random(seed)
        base = META[key][2]
        viewers = base
        users = [f"{key}{i}" for i in range(80)]
        for dur, vmul, cpm, pool in SCRIPTS[key] * 3:
            start = self.clock()
            while self.clock() - start < dur:
                await asyncio.sleep(self.tick)
                now, dt = self.clock(), self.tick * self.clock.speed
                viewers += (base * vmul - viewers) * 0.2 + rng.gauss(0, base * 0.004)
                st.add_viewers(now, int(viewers))
                for _ in range(_poisson(rng, cpm / 60 * dt)):
                    if rng.random() < 0.15:
                        users.append(f"{key}{len(users)}")
                    st.add_chat(now - rng.random() * dt, rng.choice(users), rng.choice(pool))
        st.set_meta(status="종료")

    async def run(self):
        await asyncio.gather(*(self._one(k, s, i) for i, (k, s) in enumerate(zip("AB", self.stores))))
