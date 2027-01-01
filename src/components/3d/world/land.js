import * as THREE from 'three';
import { PLACES, roadRadius } from './places';
import { WILDLIFE } from './wildlife';

/* The hilltop's shape. Everything (jeep, trees, signs) asks heightAt, so nothing floats or sinks. */

export const hash = (x, y = 0) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
};
export const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
};
/* Sharp crests, with more detail high up than in the valleys, the way real ridges erode */
export const ridged = (x, y, octaves) => {
    let sum = 0, amp = 0.5, freq = 1, weight = 1;
    for (let i = 0; i < octaves; i++) {
        let n = 1 - Math.abs(noise(x * freq + i * 7.3, y * freq - i * 3.1) * 2 - 1);
        n *= n * weight;
        weight = Math.min(1, n * 1.9);
        sum += n * amp;
        amp *= 0.5;
        freq *= 2.07;
    }
    return sum;
};
const smooth = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;

const roadHeight = (a) => 1.1 + 0.9 * Math.sin(a + 0.4) + 0.5 * Math.cos(a * 2);
const roadDistance = (x, z) => Math.abs(Math.hypot(x, z) - roadRadius(Math.atan2(z, x)));
/* The drive from the front door down to the road */
const driveway = (x, z) => (z > 6 && z < 25 ? Math.abs(x) : 99);

export const heightAt = (x, z) => {
    const r = Math.hypot(x, z), a = Math.atan2(z, x);
    let h = 0.6 + noise(x * 0.08 + 5, z * 0.08 + 5) * 2.5 + noise(x * 0.3, z * 0.3) * 0.35;
    h = lerp(1.7, h, smooth(r, 9, 17)); // level ground for the house
    h = lerp(lerp(1.7, roadHeight(a), smooth(z, 9, 21)), h, smooth(driveway(x, z), 2, 6));
    h = lerp(roadHeight(a), h, smooth(roadDistance(x, z), 2, 10));
    const edge = 39.4 + noise(Math.cos(a) * 3 + 8, Math.sin(a) * 3 + 8) * 3.4;
    if (r > edge) {
        const d = r - edge;
        h -= d * 0.72 * smooth(d, 0, 7) + d * 0.1 - noise(x * 0.16, z * 0.16) * Math.min(5, d * 0.4);
    }
    return h;
};
/* Metres of packed earth under this point: above 0 is off the track */
export const offRoad = (x, z) => Math.min(roadDistance(x, z), driveway(x, z)) - 2.2;
/* What a wheel feels: washboard on the track, tussocks beside it */
export const wheelHeight = (x, z) => heightAt(x, z) + (offRoad(x, z) > 0 ? noise(x * 1.9, z * 1.9) * 0.11 : noise(x * 1.3, z * 1.3) * 0.035);

/* Flat ground used for planting */
export const freeGround = (x, z, gap = 3.4) => {
    if (roadDistance(x, z) < gap || driveway(x, z) < gap || Math.hypot(x, z) < 12) return false;
    if (WILDLIFE.some((w) => w.altitude === 0 && Math.hypot(x - w.x, z - w.z) < 4.2)) return false;
    return !PLACES.some((p) => Math.hypot(x - p.x, z - p.z) < 6.5 || Math.hypot(x - p.post.x, z - p.post.z) < 3.4);
};

const finish = (geometry, colourFn) => {
    geometry.computeVertexNormals();
    const pos = geometry.attributes.position, normal = geometry.attributes.normal;
    const colours = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
        colourFn(c, pos.getX(i), pos.getY(i), pos.getZ(i), normal.getY(i));
        c.toArray(colours, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    return geometry;
};
const raise = (geometry, heightFn) => {
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightFn(pos.getX(i), pos.getZ(i)));
    return geometry;
};

const GRASS = new THREE.Color('#66703a'), MOSS = new THREE.Color('#44542c'), DRY = new THREE.Color('#9c8d55'), ROCK = new THREE.Color('#6d675e');
export const grassColour = (c, x, z) => c.copy(MOSS).lerp(GRASS, noise(x * 0.16 + 3, z * 0.16)).lerp(DRY, smooth(noise(x * 0.11, z * 0.11 + 9), 0.5, 0.95) * 0.65);

const EDGE = 50;
export const hillGeometry = (detail) => {
    const g = new THREE.PlaneGeometry(EDGE * 2, EDGE * 2, detail, detail).rotateX(-Math.PI / 2);
    // Round, so no square corners hang over the valley
    const pos = g.attributes.position, keep = [];
    for (let i = 0; i < g.index.count; i += 3) {
        const tri = [0, 1, 2].map((k) => g.index.getX(i + k));
        if (tri.every((v) => Math.hypot(pos.getX(v), pos.getZ(v)) < EDGE)) keep.push(...tri);
    }
    g.setIndex(keep);
    return finish(raise(g, heightAt), (c, x, y, z, slope) => { grassColour(c, x, z).lerp(ROCK, 1 - smooth(slope, 0.6, 0.82)); });
};

/* The wooded valley all round the hill, rising into the next ridges */
export const valleyAt = (x, z) => {
    const r = Math.hypot(x, z);
    if (r < EDGE) return heightAt(x, z) - 0.35;
    const rim = heightAt((x / r) * EDGE, (z / r) * EDGE) - 0.35;
    const floor = -44 + noise(x * 0.02, z * 0.02) * 10;
    const down = lerp(rim, floor, smooth(r, EDGE, 104) ** 0.8);
    return down + smooth(r, 96, 330) * (ridged(x * 0.0085 + 4, z * 0.0085 + 1, 5) * 108 - 6);
};
export const valleyGeometry = (around, out) => {
    const points = [], index = [];
    for (let j = 0; j <= out; j++) {
        const r = EDGE - 3 + (j / out) ** 1.5 * 330;
        for (let i = 0; i <= around; i++) {
            const a = (i / around) * Math.PI * 2;
            points.push(Math.cos(a) * r, 0, Math.sin(a) * r);
            if (i < around && j < out) { const k = j * (around + 1) + i; index.push(k, k + 1, k + around + 1, k + 1, k + around + 2, k + around + 1); }
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    g.setIndex(index);
    const deep = new THREE.Color('#1f3320'), light = new THREE.Color('#4a5f38'), field = new THREE.Color('#82894c');
    return finish(raise(g, valleyAt), (c, x, y, z, slope) => {
        c.copy(deep).lerp(light, noise(x * 0.04, z * 0.04)).lerp(field, smooth(noise(x * 0.022 + 9, z * 0.022), 0.62, 0.8) * smooth(slope, 0.7, 0.95) * 0.7);
    });
};

/* The distant misty mountain range behind Kalimpong: one broad ridge, lower hills either side */
const bump = (x, centre, width) => Math.exp(-(((x - centre) / width) ** 2));
const rangeHeight = (x, z) => {
    const spine = Math.max(0, 1 - Math.abs(z + 2) / 24);
    const peaks = 10.5 * bump(x, 12, 8) + 7.5 * bump(x, 23, 7) + 6.2 * bump(x, 1, 7) + 7.4 * bump(x, -13, 8) + 6.4 * bump(x, 39, 7) + 6.6 * bump(x, -33, 9) + 5.4 * bump(x, 57, 9) + 5 * bump(x, -56, 11) + 4 * bump(x, 78, 12) + 2.6;
    return peaks * spine ** 1.1 * (0.42 + ridged(x * 0.075 + 9, z * 0.075 + 4, 8) * 1.18);
};
export const rangeGeometry = (wide, deep) => {
    const rock = new THREE.Color('#4d5661'), snow = new THREE.Color('#fbfdff');
    return finish(raise(new THREE.PlaneGeometry(220, 48, wide, deep).rotateX(-Math.PI / 2), rangeHeight), (c, x, y, z, slope) => {
        const line = 2.6 + noise(x * 0.4, z * 0.4) * 2.4;
        c.copy(rock).lerp(snow, smooth(y, line, line + 2) * smooth(slope, 0.3, 0.52));
    });
};
