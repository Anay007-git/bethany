import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (s, c, next) => next(/^\.\/(land|places|sim|plants|wildlife)$/.test(s) ? `${s}.js` : s, c) });
const world = '../src/components/3d/world/';
const { createSim, stepSim } = await import(`${world}sim.js`);
const { PLACES, LIMIT, onRoad } = await import(`${world}places.js`);
const { WILDLIFE } = await import(`${world}wildlife.js`);
const { plant, solidPlants } = await import(`${world}plants.js`);
const { heightAt } = await import(`${world}land.js`);

const plants = solidPlants(plant(true));
const make = (keys = [], solids = plants) => Object.assign({ keys: new Set(keys), stick: null, driving: true, place: null }, createSim(solids));
const run = (sim, seconds, each) => { for (let i = 0; i < seconds * 60; i++) { stepSim(sim, 1 / 60); each?.(i); } return sim; };
const sound = (s) => [s.x, s.y, s.z, s.heading, s.speed, s.pitch, s.roll, ...s.lift].every(Number.isFinite);

test('left alone, the jeep keeps going round the road', () => {
    const s = Object.assign(make(), { driving: false }), sectors = new Set();
    let worst = 0;
    run(s, 70, () => { sectors.add(Math.floor((Math.atan2(s.z, s.x) + Math.PI) * 2)); const r = onRoad(Math.atan2(s.z, s.x)); worst = Math.max(worst, Math.hypot(r.x - s.x, r.z - s.z)); });
    assert.ok(sectors.size >= 12, `sectors ${sectors.size}`);
    assert.ok(worst < 2.2, `strayed ${worst}`);
    assert.ok(sound(s));
});
test('full throttle from rest: believable pull and top speed', () => {
    const s = make(['KeyW'], []);
    run(s, 1.5);
    assert.ok(s.speed > 4 && s.speed < 9, `after 1.5 s ${s.speed}`);
});
test('brakes stop it, then reverse engages', () => {
    const s = make([], []);
    const f = { x: Math.sin(s.heading), z: Math.cos(s.heading) };
    s.vx = f.x * 9; s.vz = f.z * 9;
    s.keys.add('KeyS');
    let stop = 0;
    run(s, 4, (i) => { if (!stop && s.speed < 0.1) stop = i / 60; });
    assert.ok(stop > 0.6 && stop < 2, `stopped after ${stop}`);
    assert.ok(s.speed < -1, `reverse ${s.speed}`);
});
test('left key turns left', () => {
    const s = make(['KeyW', 'KeyA'], []), h = s.heading;
    run(s, 1);
    assert.ok(s.heading > h + 0.2);
});
test('the handbrake makes it slide', () => {
    const slip = (keys) => { const s = make(keys, []); s.vx = Math.sin(s.heading) * 11; s.vz = Math.cos(s.heading) * 11; let most = 0; run(s, 0.9, () => { most = Math.max(most, s.slip); }); return most; };
    assert.ok(slip(['KeyA', 'Space']) > slip(['KeyA']) * 1.5);
});
test('parked on a slope it stays put', () => {
    const s = make(), x = s.x, z = s.z;
    run(s, 4);
    assert.ok(Math.hypot(s.x - x, s.z - z) < 0.3);
});
test('a tree stops it, and the parapet holds', () => {
    const s = make(['KeyW'], [[0, -24, 0.3]]);
    Object.assign(s, { x: -8, z: -24, heading: Math.PI / 2 });
    let hit = 0;
    run(s, 2, () => { hit = Math.max(hit, s.hit); assert.ok(Math.hypot(s.x, s.z + 24) > 0.9); });
    assert.ok(hit > 0.2, `hit ${hit}`);
    for (let a = 0; a < 6.2; a += 0.7) {
        const t = make(['KeyW']);
        Object.assign(t, { x: Math.cos(a) * 30, z: Math.sin(a) * 30, heading: Math.atan2(Math.cos(a), Math.sin(a)) });
        run(t, 4, () => assert.ok(Math.hypot(t.x, t.z) < LIMIT + 0.3));
        assert.ok(sound(t));
    }
});
test('every stop can be reached from the road, past the trees', () => {
    for (const p of PLACES) {
        const s = make(), from = onRoad(Math.atan2(p.z, p.x)), best = [];
        Object.assign(s, { x: from.x, z: from.z, heading: Math.atan2(p.x - from.x, p.z - from.z) });
        run(s, 8, () => {
            const want = Math.atan2(p.x - s.x, p.z - s.z), diff = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading));
            s.stick = { x: -Math.max(-1, Math.min(1, diff * 2)), y: -0.5 };
            if (s.place === p.id) best.push(1);
        });
        assert.ok(best.length, `${p.id} not reached`);
    }
});
test('driving through the pile scatters the oranges and they come to rest', () => {
    const s = make(['KeyW'], []), o = s.oranges[0].p;
    Object.assign(s, { x: o.x - 5, z: o.z, heading: Math.PI / 2 });
    run(s, 2.5);
    assert.ok(s.oranges.filter((b) => b.p.distanceTo(b.home) > 0.8).length > 10);
    s.keys.clear();
    run(s, 14);
    assert.ok(s.oranges.every((b) => Number.isFinite(b.p.y) && b.p.y > heightAt(b.p.x, b.p.z) - 0.5));
});
test('no tree grows on the road or in a stop', () => {
    for (const [x, z] of plants) {
        const r = onRoad(Math.atan2(z, x));
        assert.ok(Math.hypot(r.x - x, r.z - z) > 2.6);
        assert.ok(PLACES.every((p) => Math.hypot(p.x - x, p.z - z) > p.radius));
    }
});

test('every stop has a story chapter and trail clue', () => {
    for (const p of PLACES) {
        assert.ok(p.chapter && p.eyebrow && p.title && p.text.length > 40 && p.clue && p.action, p.id);
    }
});

test('all Darjeeling hills wildlife are safely placed and spottable from the road', () => {
    assert.equal(WILDLIFE.length, 6);
    for (const w of WILDLIFE) {
        assert.ok(w.id && w.name && w.localName && w.fact && w.hint, w.id);
        if (w.altitude === 0) {
            const distFromOrigin = Math.hypot(w.x, w.z);
            assert.ok(distFromOrigin < LIMIT - 1.5, `${w.id} too close to parapet: ${distFromOrigin}`);
            const road = onRoad(Math.atan2(w.z, w.x));
            assert.ok(Math.hypot(road.x - w.x, road.z - w.z) >= 3.4, `${w.id} too close to road center`);
            assert.ok(PLACES.every((p) => Math.hypot(p.x - w.x, p.z - w.z) >= 4.5), `${w.id} overlaps a stop`);
        }
        const near = onRoad(w.angle);
        const s = make();
        Object.assign(s, { x: near.x, z: near.z });
        stepSim(s, 1 / 60);
        assert.ok(s.wildlifeAll.includes(w.id), `${w.id} not spotted from road angle ${w.angle}; saw ${s.wildlifeAll}`);
    }
});
