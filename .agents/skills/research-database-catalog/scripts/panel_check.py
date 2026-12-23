"""Check only user-defined expected periods; never infer a market calendar."""
from collections import defaultdict


def ordinal(d, freq):
    if freq == 'year':
        return d.year
    if freq == 'quarter':
        return d.year*4 + (d.month-1)//3
    if freq == 'month':
        return d.year*12 + d.month-1
    raise ValueError("频率应为 year、quarter 或 month")


def label(number, freq):
    if freq == 'year':
        return str(number)
    if freq == 'quarter':
        return f"{number//4}-Q{number%4+1}"
    return f"{number//12}-{number%12+1:02d}"


class Panel:
    def __init__(self, freq, entities, start, end, balanced):
        self.freq, self.entities = freq, entities
        self.start = ordinal(start, freq) if start else None
        self.end = ordinal(end, freq) if end else None
        if balanced and (self.start is None or self.end is None):
            raise ValueError("--balanced 需要同时给出 --start 和 --end")
        self.balanced = balanced
        self.counts = defaultdict(set)
        self.repeated = self.invalid = self.outside = 0

    def add(self, keys, when):
        if when is None or keys is None:
            self.invalid += 1
            return
        n = ordinal(when, self.freq)
        bucket = self.counts[keys]
        if (self.start is not None and n < self.start) or (self.end is not None and n > self.end):
            self.outside += 1
            return
        if n in bucket:
            self.repeated += 1
        bucket.add(n)

    def result(self):
        gaps = affected = expected = empty = seen = 0
        examples = []
        for serial,bucket in enumerate(self.counts.values(),1):
            if not bucket and not self.balanced:
                empty += 1
                continue
            lo = self.start if self.balanced else min(bucket)
            hi = self.end if self.balanced else max(bucket)
            size = hi-lo+1
            expected += size
            seen += len(bucket)
            gaps += size-len(bucket)
            if size>len(bucket):
                affected += 1
                if len(examples)<8:
                    missing=[]
                    for x in range(lo,hi+1):
                        if x not in bucket:
                            missing.append(label(x,self.freq))
                            if len(missing)>=10:
                                break
                    examples.append(dict(entity_ordinal=serial,periods=missing))
        return dict(frequency=self.freq,entity_columns=self.entities,balanced=self.balanced,
                    entities=len(self.counts),observed_entity_periods=seen,
                    expected_entity_periods=expected,missing_entity_periods=gaps,
                    affected_entities=affected,no_in_range_rows=empty,skipped_invalid=self.invalid,
                    repeated_entity_periods=self.repeated,rows_outside=self.outside,examples=examples,
                    passed=bool(seen and not (gaps or self.invalid or self.repeated or empty)),
                    scope='按首次有效出现顺序匿名编号，仅查出现过的主体。默认逐主体首尾之间，平衡模式按指定区间。每主体每期预期一行。')
