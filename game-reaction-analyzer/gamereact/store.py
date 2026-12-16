"""방송별 분 단위 집계 저장소. 닉네임은 저장하지 않고, 참여자 수를 세기 위한 해시만 메모리에 둔다."""
import hashlib
import os
import threading
import time
from collections import Counter

from .lexicon import analyze_message

_SALT = os.urandom(16)  # 실행할 때마다 바뀌는 값: 해시를 다른 세션과 연결할 수 없다


def anon(author_id: str) -> str:
    return hashlib.sha256(_SALT + (author_id or "").encode()).hexdigest()[:12]


class Minute:
    __slots__ = ("chats", "pos", "neg", "hype", "questions", "authors", "words", "cats", "samples", "viewers", "support")

    def __init__(self):
        self.chats = self.pos = self.neg = self.hype = self.questions = self.support = 0
        self.authors = set()
        self.words = Counter()
        self.cats = Counter()
        self.samples = []
        self.viewers = []

    def row(self):
        n = self.chats or 1
        return {
            "chats": self.chats, "unique_chatters": len(self.authors),
            "viewers": round(sum(self.viewers) / len(self.viewers)) if self.viewers else None,
            "pos_ratio": round(self.pos / n, 3), "neg_ratio": round(self.neg / n, 3),
            "hype_ratio": round(self.hype / n, 3), "question_ratio": round(self.questions / n, 3),
            "support_events": self.support,
            "top_words": [w for w, _ in self.words.most_common(5)],
            "categories": dict(self.cats),
        }


class StreamStore:
    def __init__(self, video_id, clock=time.time):
        self.video_id = video_id
        self.now = clock
        self.lock = threading.Lock()
        self.meta = {"video_id": video_id, "title": "", "channel": "", "status": "연결 중",
                     "start_ts": None, "last_error": "", "chat_enabled": True}
        self.minutes = {}            # 방송 시작 후 몇 분째 -> Minute
        self.first_seen = {}         # 익명 해시 -> 처음 본 분
        self.words = Counter()
        self.cats = Counter()
        self.totals = Counter()

    def set_meta(self, **kw):
        with self.lock:
            self.meta.update(kw)

    def _minute_index(self, ts):
        if self.meta["start_ts"] is None:
            self.meta["start_ts"] = ts
        return max(0, int((ts - self.meta["start_ts"]) // 60))

    def _m(self, idx):
        if idx not in self.minutes:
            self.minutes[idx] = Minute()
        return self.minutes[idx]

    def add_viewers(self, ts, count):
        with self.lock:
            self._m(self._minute_index(ts)).viewers.append(count)

    def add_chat(self, ts, author_id, text, kind="textMessageEvent"):
        with self.lock:
            idx = self._minute_index(ts)
            m = self._m(idx)
            if kind != "textMessageEvent":
                m.support += 1
                self.totals["support"] += 1
                if not text:
                    return
            a = anon(author_id)
            self.first_seen.setdefault(a, idx)
            r = analyze_message(text)
            m.chats += 1
            m.authors.add(a)
            m.pos += r["pos"]; m.neg += r["neg"]; m.hype += r["hype"]; m.questions += r["question"]
            m.words.update(r["words"])
            m.cats.update(r["categories"])
            self.words.update(r["words"])
            self.cats.update(r["categories"])
            self.totals.update(chats=1, pos=r["pos"], neg=r["neg"], hype=r["hype"], questions=r["question"])
            # 순간 설명용 예시 문장 (닉네임 없이 본문만, 분당 최대 6개)
            if len(m.samples) < 6 and 4 <= len(text) <= 80:
                m.samples.append(text)

    def timeline(self):
        """완료된 분 + 현재 분의 행 목록 (빈 분은 0으로 채움)."""
        with self.lock:
            if not self.minutes:
                return []
            last = max(self.minutes)
            rows = []
            for i in range(min(self.minutes), last + 1):
                m = self.minutes.get(i) or Minute()
                rows.append({"minute": i, **m.row(), "samples": list(m.samples)})
            return rows

    def summary(self):
        with self.lock:
            n = self.totals["chats"] or 1
            vs = [v for m in self.minutes.values() for v in m.viewers]
            return {
                **self.meta,
                "minutes_observed": len(self.minutes),
                "total_chats": self.totals["chats"],
                "unique_chatters": len(self.first_seen),
                "avg_viewers": round(sum(vs) / len(vs)) if vs else None,
                "peak_viewers": max(vs) if vs else None,
                "current_viewers": vs[-1] if vs else None,
                "pos_ratio": round(self.totals["pos"] / n, 3),
                "neg_ratio": round(self.totals["neg"] / n, 3),
                "hype_ratio": round(self.totals["hype"] / n, 3),
                "question_ratio": round(self.totals["questions"] / n, 3),
                "support_events": self.totals["support"],
                "top_words": self.words.most_common(15),
                "categories": self.cats.most_common(),
            }
