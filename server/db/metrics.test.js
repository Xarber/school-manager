const assert = require('node:assert/strict');
const { test } = require('node:test');
const { requestMetrics, percentile } = require('./metrics');
const { container } = require('./testContainer');
const { fixture } = require('./testApi');
const budgets = require('../../config/performance-budgets.json').backend;

test('operator metrics use bounded samples, count interruptions only once and expire idle windows', () => {
    let time = 0;
    const metrics = requestMetrics(() => time);
    assert.equal(metrics.snapshot().p95Ms, null);
    const slow = metrics.start();
    for (let i = 0; i < 19; i++) {
        const done = metrics.start();
        time += i + 1;
        done(i === 0 ? 503 : 200);
        done(0);
    }
    assert.equal(metrics.snapshot().active, 1);
    slow(0);
    const summary = metrics.snapshot();
    assert.equal(summary.active, 0);
    assert.equal(summary.sampled, 20);
    assert.equal(summary.failed, 1);
    assert.equal(summary.interrupted, 1);
    assert.equal(summary.p95Ms, 19);
    for (let i = 0; i < 4100; i++) metrics.start()(204);
    assert.equal(metrics.snapshot().sampled, 4096);
    assert.equal(metrics.snapshot().failed, 0);
    time += 300_000;
    assert.equal(metrics.snapshot().sampled, 0);
    assert.equal(metrics.snapshot().p95Ms, null);
});

test('public health is independent of private metrics and fails closed on a service outage', async t => {
    const { app, base, add } = await fixture(t);
    const service = container();
    app.locals.identity = { serviceRecords: async () => service.records };
    const student = await add('health-check');
    const timings = { health: [], api: [] };
    for (let i = 0; i < 20; i++) {
        const begin = performance.now();
        const live = await fetch(base + '/health/live');
        const status = await live.json();
        assert.equal(status.ok, true);
        assert.equal(status.service, 'school-manager');
        assert.equal(status.metrics, undefined);
        assert.match(live.headers.get('cache-control'), /no-store/);
        timings.health.push(performance.now() - begin);

        const start = performance.now();
        await student.request('management/teacher', null);
        timings.api.push(performance.now() - start);
    }
    for (const [label, durations] of Object.entries(timings)) {
        const p95 = percentile(durations, 0.95);
        t.diagnostic(label + ' loopback p95 with isolated storage, 20 samples, ' + p95.toFixed(1) + ' ms');
        assert.ok(p95 <= budgets[label + 'P95Ms']);
    }
    const ready = () => fetch(base + '/health/ready');
    assert.deepEqual(await (await ready()).json(), { ok: true });
    app.locals.identity.serviceRecords = async () => { throw new Error('simulated outage'); };
    const failed = await ready();
    assert.equal(failed.status, 503);
    assert.deepEqual(await failed.json(), { ok: false });
    assert.equal((await fetch(base + '/health/live')).status, 200);
});

test('one application cannot spend another application’s allowance on a shared router', () => {
    const { limit } = require('./middleware/limits');
    const admit = limit(2);
    const first = {};
    const second = {};
    const result = app => admit({ app, ip: '127.0.0.1' }, {
        set(header, seconds) { assert.equal(header, 'Retry-After'); assert.ok(Number(seconds) > 0); },
        status(code) { return { json: () => code }; },
    }, () => 200);
    assert.deepEqual([result(first), result(first), result(first)], [200, 200, 429]);
    assert.deepEqual([result(second), result(first)], [200, 429]);
});
