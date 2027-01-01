import * as THREE from 'three';
import { heightAt } from './land';
import { LIMIT, onRoad, PLACES } from './places';

/* The jeep and the oranges. Plain numbers, stepped once a frame, no React. */

const START = 1.95;
const STALL = PLACES.find((p) => p.id === 'booking');
export const ORANGE = 0.42;

/* x, z, radius of everything solid */
const SOLID = [
    [-3.2, 0, 5.2], [3.2, 0, 5.2], [0, 0, 5.4],
    ...PLACES.filter((p) => p.id !== 'rooms').map((p) => {
        const r = Math.hypot(p.x, p.z), k = p.id === 'amenities' ? (r - 4.6) / r : (r + 3.4) / r;
        return [p.x * k, p.z * k, p.id === 'reviews' ? 2.5 : 1.7];
    }),
];

const pile = () => {
    const balls = [];
    const r = Math.hypot(STALL.x, STALL.z), ux = STALL.x / r, uz = STALL.z / r; // outward, and across
    const cx = STALL.x - uz * 5.2, cz = STALL.z + ux * 5.2, base = heightAt(cx, cz);
    for (let level = 0, n = 4; n > 0; level++, n--) {
        for (let i = 0; i < n * n; i++) {
            balls.push(new THREE.Vector3(cx + ((i % n) - (n - 1) / 2) * ORANGE * 2, base + ORANGE + level * ORANGE * 1.45, cz + (Math.floor(i / n) - (n - 1) / 2) * ORANGE * 2));
        }
    }
    return balls;
};

/* Added to the page's own { keys, stick, driving, place } when the world loads */
export const createSim = () => {
    const at = onRoad(START), ahead = onRoad(START - 0.1);
    return {
        x: at.x, z: at.z, y: heightAt(at.x, at.z), heading: Math.atan2(ahead.x - at.x, ahead.z - at.z),
        speed: 0, steer: 0, pitch: 0, roll: 0, lean: 0, bounce: 0, wheel: 0,
        loose: false, oranges: pile().map((p) => ({ home: p.clone(), p, v: new THREE.Vector3(), q: new THREE.Quaternion() })),
    };
};

const turnTo = (sim, wanted) => {
    const diff = Math.atan2(Math.sin(wanted - sim.heading), Math.cos(wanted - sim.heading));
    return THREE.MathUtils.clamp(diff * 2.2, -1, 1);
};
const held = (sim, ...names) => names.some((n) => sim.keys.has(n));

const readInput = (sim) => {
    if (!sim.driving) {
        // Nobody at the wheel: amble round the loop
        const t = onRoad(Math.atan2(sim.z, sim.x) - 0.2);
        return { gas: 0.42, turn: turnTo(sim, Math.atan2(t.x - sim.x, t.z - sim.z)) };
    }
    if (sim.stick) {
        const push = Math.min(1, Math.hypot(sim.stick.x, sim.stick.y));
        return push < 0.15 ? { gas: 0, turn: 0 } : { gas: push, turn: turnTo(sim, Math.atan2(sim.stick.x, sim.stick.y)) };
    }
    return {
        gas: (held(sim, 'KeyW', 'ArrowUp') ? 1 : 0) - (held(sim, 'KeyS', 'ArrowDown') ? 0.7 : 0),
        turn: (held(sim, 'KeyA', 'ArrowLeft') ? 1 : 0) - (held(sim, 'KeyD', 'ArrowRight') ? 1 : 0),
        brake: held(sim, 'Space'),
    };
};

const axis = new THREE.Vector3(), spin = new THREE.Quaternion(), gap = new THREE.Vector3();

const stepOranges = (sim, dt) => {
    const list = sim.oranges;
    if (!sim.loose) {
        if (!list.some((o) => Math.hypot(o.p.x - sim.x, o.p.z - sim.z) < 1.9)) return;
        sim.loose = true;
    }
    for (const o of list) {
        const dx = o.p.x - sim.x, dz = o.p.z - sim.z, d = Math.hypot(dx, dz) || 1, reach = 1.45 + ORANGE;
        if (d < reach && o.p.y - sim.y < 2) {
            const hit = Math.abs(sim.speed) * 1.05 + 1;
            o.p.x += (dx / d) * (reach - d);
            o.p.z += (dz / d) * (reach - d);
            o.v.set((dx / d) * hit, Math.max(o.v.y, Math.abs(sim.speed) * 0.28), (dz / d) * hit);
        }
        o.v.y -= 20 * dt;
        o.p.addScaledVector(o.v, dt);
        const ground = heightAt(o.p.x, o.p.z) + ORANGE;
        if (o.p.y < ground) {
            o.p.y = ground;
            o.v.y = o.v.y < -2 ? -o.v.y * 0.42 : 0;
            // Roll downhill, but rest on gentle slopes
            const sx = (heightAt(o.p.x + 0.3, o.p.z) - heightAt(o.p.x - 0.3, o.p.z)) / 0.6, sz = (heightAt(o.p.x, o.p.z + 0.3) - heightAt(o.p.x, o.p.z - 0.3)) / 0.6;
            if (Math.hypot(sx, sz) > 0.22) { o.v.x -= sx * 9 * dt; o.v.z -= sz * 9 * dt; }
            const drag = Math.exp(-dt * 1.3);
            o.v.x *= drag; o.v.z *= drag;
            if (Math.hypot(o.v.x, o.v.z) < 0.12) { o.v.x = 0; o.v.z = 0; }
        }
        const going = Math.hypot(o.v.x, o.v.z);
        if (going > 0) o.q.premultiply(spin.setFromAxisAngle(axis.set(o.v.z / going, 0, -o.v.x / going), (going / ORANGE) * dt));
        if (o.p.y < -14) { o.p.copy(o.home); o.p.y += 3; o.v.set(0, 0, 0); } // over the edge: back to the stall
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

export const stepSim = (sim, dt) => {
    const { gas, turn, brake } = readInput(sim);
    const before = sim.speed;
    sim.speed += gas * 17 * dt;
    sim.speed *= Math.exp(-dt * (brake ? 5 : gas ? 1.15 : 2));
    if (!gas && Math.abs(sim.speed) < 0.05) sim.speed = 0;
    sim.steer += (turn - sim.steer) * (1 - Math.exp(-dt * 8));
    // Tighter turns at low speed, calmer at high speed
    sim.heading += sim.steer * sim.speed * dt * (0.34 / (1 + Math.abs(sim.speed) * 0.05));
    const fx = Math.sin(sim.heading), fz = Math.cos(sim.heading);
    sim.x += fx * sim.speed * dt;
    sim.z += fz * sim.speed * dt;

    for (const [x, z, r] of SOLID) {
        const dx = sim.x - x, dz = sim.z - z, d = Math.hypot(dx, dz) || 1, reach = r + 1.3;
        if (d < reach) { sim.x = x + (dx / d) * reach; sim.z = z + (dz / d) * reach; sim.speed *= Math.exp(-dt * 6); }
    }
    const out = Math.hypot(sim.x, sim.z);
    if (out > LIMIT) { sim.x *= LIMIT / out; sim.z *= LIMIT / out; sim.speed *= Math.exp(-dt * 5); }

    // Sit on the ground under the four wheels
    const under = (f, s) => heightAt(sim.x + fx * f + fz * s, sim.z + fz * f - fx * s);
    const front = (under(1.25, 0.75) + under(1.25, -0.75)) / 2, back = (under(-1.25, 0.75) + under(-1.25, -0.75)) / 2;
    const left = (under(1.25, 0.75) + under(-1.25, 0.75)) / 2, right = (under(1.25, -0.75) + under(-1.25, -0.75)) / 2;
    const soft = 1 - Math.exp(-dt * 12);
    sim.y += ((front + back) / 2 - sim.y) * (1 - Math.exp(-dt * 18));
    sim.pitch += (-Math.atan2(front - back, 2.5) - sim.pitch) * soft;
    sim.roll += (Math.atan2(left - right, 1.5) - sim.roll) * soft;
    const push = dt > 0 ? (sim.speed - before) / dt : 0;
    sim.bounce += (THREE.MathUtils.clamp(-push * 0.006, -0.07, 0.07) - sim.bounce) * (1 - Math.exp(-dt * 6));
    sim.lean += (-sim.steer * sim.speed * 0.008 - sim.lean) * (1 - Math.exp(-dt * 6));
    sim.wheel += (sim.speed / 0.46) * dt;

    const near = PLACES.find((p) => Math.hypot(p.x - sim.x, p.z - sim.z) < p.radius);
    sim.place = near ? near.id : null;
    stepOranges(sim, dt);
};
