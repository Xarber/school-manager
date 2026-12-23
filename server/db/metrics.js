// Only duration and outcome stay in memory. An elapsed clock keeps the
// window stable if the operator corrects the system time.
const windowMs = 5 * 60_000;
const maxSamples = 4096;

function percentile(values, fraction) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.ceil(sorted.length * fraction) - 1];
}

function requestMetrics(clock = () => performance.now()) {
    const samples = [];
    let cursor = 0;
    let active = 0;

    function start() {
        active++;
        const started = clock();
        let finished = false;
        return status => {
            if (finished) return;
            finished = true;
            active--;
            const time = clock();
            samples[cursor] = { time, duration: Math.ceil(time - started), status };
            cursor = (cursor + 1) % maxSamples;
        };
    }

    function snapshot() {
        const since = clock() - windowMs;
        const recent = samples.filter(row => row.time > since);
        return {
            active,
            sampled: recent.length,
            failed: recent.filter(row => row.status >= 500).length,
            interrupted: recent.filter(row => row.status === 0).length,
            p95Ms: percentile(recent.map(row => row.duration), 0.95),
            memoryBytes: process.memoryUsage().rss,
        };
    }
    return { start, snapshot };
}

module.exports = { requestMetrics, percentile };
