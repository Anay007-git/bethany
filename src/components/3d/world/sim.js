import * as THREE from 'three';
import { heightAt, offRoad, wheelHeight } from './land';
import { LIMIT, onRoad, PLACES } from './places';
import { WILDLIFE } from './wildlife';

/* The jeep and the oranges, in metres, seconds and metres per second. No React.
   Forward is (sin heading, cos heading); left is (cos heading, -sin heading). */

const START = 1.95;
const STALL = PLACES.find((p) => p.id === 'booking');
export const ORANGE = 0.3;
const G = 9.8, AXLE = 1.18, TRACK = 0.74;
/* Top speed of each gear. Fourth is as fast as this hill allows, about 60 km/h. */
const GEARS = [4.6, 8.4, 12.6, 17];

/* x, z, radius of everything built */
const BUILT = [
    [-3.2, 0, 4.9], [3.2, 0, 4.9], [0, 0, 5.2],
    ...PLACES.map((p) => [p.post.x, p.post.z, 0.9]),
    ...PLACES.filter((p) => p.id !== 'rooms').map((p) => {
        const r = Math.hypot(p.x, p.z), k = p.id === 'amenities' ? (r - 4.6) / r : (r + 3.4) / r;
        return [p.x * k, p.z * k, p.id === 'reviews' ? 2.5 : 1.7];
    }),
];

const pile = () => {
    const balls = [];
    const r = Math.hypot(STALL.x, STALL.z), ux = STALL.x / r, uz = STALL.z / r; // outward, and across
    const cx = STALL.x - uz * 4.8, cz = STALL.z + ux * 4.8, base = heightAt(cx, cz);
    for (let level = 0, n = 4; n > 0; level++, n--) {
        for (let i = 0; i < n * n; i++) {
            balls.push(new THREE.Vector3(cx + ((i % n) - (n - 1) / 2) * ORANGE * 2, base + ORANGE + level * ORANGE * 1.45, cz + (Math.floor(i / n) - (n - 1) / 2) * ORANGE * 2));
        }
    }
    return balls;
};

/* Added to the page's own { keys, stick, driving, place } when the world loads */
export const createSim = (plants = []) => {
    const at = onRoad(START), ahead = onRoad(START - 0.1);
    return {
        x: at.x, z: at.z, y: heightAt(at.x, at.z), heading: Math.atan2(ahead.x - at.x, ahead.z - at.z),
        vx: 0, vz: 0, vy: 0, yaw: 0, speed: 0, slip: 0, steer: 0, gas: 0, braking: false, gear: 1, rpm: 0.15, rough: 0, hit: 0, left: 0,
        nose: 0, bank: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0, wheel: 0, lift: [0, 0, 0, 0],
        solid: [...BUILT, ...plants],
        wildlife: null,
        wildlifeAll: [],
        loose: false, oranges: pile().map((p) => ({ home: p.clone(), p, v: new THREE.Vector3(), q: new THREE.Quaternion() })),
    };
};

const clamp = THREE.MathUtils.clamp;
const held = (sim, ...names) => names.some((n) => sim.keys.has(n));

const readInput = (sim) => {
    if (!sim.driving) {
        // Nobody at the wheel: amble round the loop
        const t = onRoad(Math.atan2(sim.z, sim.x) - 0.2), wanted = Math.atan2(t.x - sim.x, t.z - sim.z);
        const diff = Math.atan2(Math.sin(wanted - sim.heading), Math.cos(wanted - sim.heading));
        return { gas: clamp((5 - sim.speed) * 0.4, 0, 0.6), turn: clamp(diff * 2.2, -1, 1) };
    }
    if (sim.stick) {
        const { x, y } = sim.stick, dead = (v) => (Math.abs(v) < 0.14 ? 0 : v);
        return { gas: dead(-y), turn: -Math.sign(x) * dead(Math.abs(x)) ** 1.4 };
    }
    return {
        gas: (held(sim, 'KeyW', 'ArrowUp') ? 1 : 0) - (held(sim, 'KeyS', 'ArrowDown') ? 1 : 0),
        turn: (held(sim, 'KeyA', 'ArrowLeft') ? 1 : 0) - (held(sim, 'KeyD', 'ArrowRight') ? 1 : 0),
        hand: held(sim, 'Space'),
    };
};

const axis = new THREE.Vector3(), spin = new THREE.Quaternion(), gap = new THREE.Vector3();

const stepOranges = (sim, dt) => {
    const list = sim.oranges;
    if (!sim.loose) {
        if (!list.some((o) => Math.hypot(o.p.x - sim.x, o.p.z - sim.z) < 2)) return;
        sim.loose = true;
    }
    const fx = Math.sin(sim.heading), fz = Math.cos(sim.heading);
    for (const o of list) {
        // Against the jeep's own outline: a rounded box 3.8 long and 1.7 wide
        const dx = o.p.x - sim.x, dz = o.p.z - sim.z, f = dx * fx + dz * fz, s = dx * fz - dz * fx;
        const nf = f - clamp(f, -1.75, 1.75), ns = s - clamp(s, -0.7, 0.7), d = Math.hypot(nf, ns), reach = 0.14 + ORANGE;
        if (d < reach && o.p.y - sim.y < 1.6) {
            const wx = d ? (nf * fx + ns * fz) / d : fx, wz = d ? (nf * fz - ns * fx) / d : fz;
            o.p.x += wx * (reach - d);
            o.p.z += wz * (reach - d);
            const closing = (sim.vx - o.v.x) * wx + (sim.vz - o.v.z) * wz;
            if (closing > 0) {
                o.v.x += wx * closing * 1.35; o.v.z += wz * closing * 1.35;
                o.v.y = Math.max(o.v.y, closing * 0.22);
            }
        }
        o.v.y -= G * dt;
        o.p.addScaledVector(o.v, dt);
        const ground = heightAt(o.p.x, o.p.z) + ORANGE;
        if (o.p.y < ground) {
            o.p.y = ground;
            o.v.y = o.v.y < -1.2 ? -o.v.y * 0.38 : 0;
            const sx = (heightAt(o.p.x + 0.3, o.p.z) - heightAt(o.p.x - 0.3, o.p.z)) / 0.6, sz = (heightAt(o.p.x, o.p.z + 0.3) - heightAt(o.p.x, o.p.z - 0.3)) / 0.6;
            if (Math.hypot(sx, sz) > 0.16) { o.v.x -= sx * 6 * dt; o.v.z -= sz * 6 * dt; }
            const drag = Math.exp(-dt * (offRoad(o.p.x, o.p.z) > 0 ? 1.5 : 0.7));
            o.v.x *= drag; o.v.z *= drag;
            if (Math.hypot(o.v.x, o.v.z) < 0.12) { o.v.x = 0; o.v.z = 0; }
        }
        const going = Math.hypot(o.v.x, o.v.z);
        if (going > 0) o.q.premultiply(spin.setFromAxisAngle(axis.set(o.v.z / going, 0, -o.v.x / going), (going / ORANGE) * dt));
        if (o.p.y < -30) { o.p.copy(o.home); o.p.y += 3; o.v.set(0, 0, 0); } // down the hillside: back to the stall
    }
    for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
            gap.subVectors(list[j].p, list[i].p);
            const d = gap.length();
            if (d >= ORANGE * 2 || d === 0) continue;
            gap.divideScalar(d);
            list[i].p.addScaledVector(gap, (d - ORANGE * 2) / 2);
            list[j].p.addScaledVector(gap, (ORANGE * 2 - d) / 2);
            const push = list[i].v.dot(gap) - list[j].v.dot(gap);
            if (push > 0) { list[i].v.addScaledVector(gap, -push * 0.85); list[j].v.addScaledVector(gap, push * 0.85); }
        }
    }
};

const shiftGear = (sim) => {
    const v = Math.abs(sim.speed);
    if (sim.speed < -0.3) sim.gear = -1;
    else if (sim.gear < 1) sim.gear = 1;
    else if (v > GEARS[sim.gear - 1] * 0.93 && sim.gear < GEARS.length) sim.gear++;
    else if (sim.gear > 1 && v < GEARS[sim.gear - 2] * 0.68) sim.gear--;
    const revs = clamp(v / (sim.gear < 0 ? 5 : GEARS[sim.gear - 1]), 0, 1);
    return Math.max(0.14 + Math.abs(sim.gas) * 0.16, revs);
};

/* Push the jeep out of a round obstacle, and take away the speed going into it */
const bounce = (sim, px, pz, nx, nz, depth) => {
    sim.x += nx * depth; sim.z += nz * depth;
    const into = sim.vx * nx + sim.vz * nz;
    if (into >= 0) return;
    sim.vx -= nx * into * 1.18; sim.vz -= nz * into * 1.18;
    // A knock on a corner turns the jeep round it
    sim.yaw += clamp(((pz - sim.z) * nx - (px - sim.x) * nz) * -into * 0.28, -1.6, 1.6);
    if (-into > 1) sim.hit = Math.max(sim.hit, Math.min(1, -into / 9));
};

const drive = (sim, { gas, turn, hand }, dt) => {
    sim.gas += (gas - sim.gas) * (1 - Math.exp(-dt * 7)); // the pedal takes a moment
    sim.steer += clamp(turn - sim.steer, -dt * 3.4, dt * 3.4);
    let fx = Math.sin(sim.heading), fz = Math.cos(sim.heading);
    let along = sim.vx * fx + sim.vz * fz, side = sim.vx * fz - sim.vz * fx;
    const grass = clamp(offRoad(sim.x, sim.z), 0, 1), v = Math.abs(along);
    sim.rough = grass;

    // Engine, brakes and everything that slows it
    const reverse = sim.gas < 0 && along < 0.5;
    sim.braking = (sim.gas < -0.05 && along > 0.5) || (sim.gas > 0.05 && along < -0.5) || !!hand;
    let push = 0;
    if (sim.braking && !hand) push = -Math.sign(along) * Math.abs(sim.gas) * 8.2;
    else if (sim.gas > 0) push = sim.gas * (Math.min(5.4, 30 / Math.max(v, 2)) * (sim.rpm > 0.98 ? 0.2 : 1)) * (1 - grass * 0.22);
    else if (reverse) push = along > -4.6 ? sim.gas * 3.4 : 0;
    const resist = 0.35 + grass * 0.8 + v * 0.05 + v * v * 0.011 + (gas ? 0 : 1.1) + (hand ? 5.2 : 0);
    const slopeF = (heightAt(sim.x + fx, sim.z + fz) - heightAt(sim.x - fx, sim.z - fz)) / 2;
    const pull = push - G * slopeF * 0.82;
    if (v < 0.25 && Math.abs(push) < 0.4 && Math.abs(slopeF) < 0.4) along = 0; // parked
    else along += pull * dt;
    along -= clamp(along, -resist * dt, resist * dt);

    // Tyres hold the jeep to its line, up to a limit. Past it, it slides.
    const grip = (hand ? 3.1 : 8.2) * (1 - grass * 0.36), lock = THREE.MathUtils.lerp(0.6, 0.17, clamp(v / 15, 0, 1));
    const wanted = (along * Math.tan(sim.steer * lock)) / (AXLE * 2), most = grip / Math.max(v, 1.2);
    const aim = clamp(wanted, -most, most) * (hand ? 1.9 : 1);
    sim.yaw += clamp(aim - sim.yaw, -dt * 7.5, dt * 7.5);
    side -= clamp(side * Math.min(1, dt * 11), -grip * dt, grip * dt);
    sim.slip = Math.abs(side);
    sim.vx = along * fx + side * fz; sim.vz = along * fz - side * fx;
    sim.heading += sim.yaw * dt;
    sim.x += sim.vx * dt; sim.z += sim.vz * dt;

    // Two circles, front and back, against everything solid
    fx = Math.sin(sim.heading); fz = Math.cos(sim.heading);
    for (const end of [1, -1]) {
        for (const [ox, oz, r] of sim.solid) {
            const px = sim.x + fx * end, pz = sim.z + fz * end, dx = px - ox, dz = pz - oz, reach = r + 0.92;
            if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
            const d = Math.hypot(dx, dz) || 1;
            if (d < reach) bounce(sim, px, pz, dx / d, dz / d, reach - d);
        }
        const px = sim.x + fx * end, pz = sim.z + fz * end, out = Math.hypot(px, pz);
        if (out > LIMIT) bounce(sim, px, pz, -px / out, -pz / out, out - LIMIT);
    }
    sim.speed = sim.vx * fx + sim.vz * fz;
    sim.rpm += (shiftGear(sim) - sim.rpm) * (1 - Math.exp(-dt * 9));

    // Body on four springs
    const wheels = [[AXLE, TRACK], [AXLE, -TRACK], [-AXLE, TRACK], [-AXLE, -TRACK]].map(([f, s]) => wheelHeight(sim.x + fx * f + fz * s, sim.z + fz * f - fx * s));
    const ground = (wheels[0] + wheels[1] + wheels[2] + wheels[3]) / 4;
    const nose = -Math.atan2((wheels[0] + wheels[1] - wheels[2] - wheels[3]) / 2, AXLE * 2), bank = Math.atan2((wheels[0] + wheels[2] - wheels[1] - wheels[3]) / 2, TRACK * 2);
    const air = sim.y - ground;
    sim.vy += (air > 0.22 ? -G : -air * 190 - sim.vy * 15) * dt;
    sim.y += sim.vy * dt;
    if (sim.y < ground - 0.2) { sim.y = ground - 0.2; sim.vy = Math.max(sim.vy, 0); }
    const load = clamp(push - Math.sign(along) * (hand ? 4 : 0), -8, 6), lean = clamp(sim.yaw * along, -8, 8);
    sim.pitchV += ((nose - load * 0.0085 - sim.pitch) * 130 - sim.pitchV * 11) * dt;
    sim.rollV += ((bank - lean * 0.013 - sim.roll) * 120 - sim.rollV * 10) * dt;
    sim.pitch += sim.pitchV * dt; sim.roll += sim.rollV * dt;
    // The ground under the wheels, smoothed: axles follow this, the body leans on top of it
    sim.nose += (nose - sim.nose) * (1 - Math.exp(-dt * 22)); sim.bank += (bank - sim.bank) * (1 - Math.exp(-dt * 22));
    // How far each wheel hangs below, or sits above, the body
    [[AXLE, TRACK], [AXLE, -TRACK], [-AXLE, TRACK], [-AXLE, -TRACK]].forEach(([f, s], i) => {
        const body = sim.y - Math.sin(sim.nose) * f + Math.sin(sim.bank) * s;
        sim.lift[i] += (clamp(wheels[i] - body, -0.2, 0.17) - sim.lift[i]) * (1 - Math.exp(-dt * 26));
    });
    if (!(hand && v > 0.3)) sim.wheel += (sim.speed / 0.46) * dt;
    else sim.wheel += (sim.speed / 0.46) * dt * 0.15;
};

const STEP = 1 / 120;
export const stepSim = (sim, dt) => {
    const input = readInput(sim);
    sim.hit *= Math.exp(-dt * 6);
    // Fixed small steps, so the jeep handles the same on a fast and a slow screen
    sim.left = Math.min(sim.left + dt, 0.1);
    while (sim.left >= STEP) { drive(sim, input, STEP); sim.left -= STEP; }
    const near = PLACES.find((p) => Math.hypot(p.x - sim.x, p.z - sim.z) < p.radius);
    sim.place = near ? near.id : null;
    const inRange = WILDLIFE
        .map((w) => ({ id: w.id, d: Math.hypot(w.x - sim.x, w.z - sim.z), r: w.spotRadius }))
        .filter((w) => w.d < w.r)
        .sort((a, b) => a.d - b.d);
    sim.wildlife = inRange.length ? inRange[0].id : null;
    sim.wildlifeAll = inRange.map((w) => w.id);
    stepOranges(sim, dt);
};
