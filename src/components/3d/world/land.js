import * as THREE from 'three';
import { PLACES, roadRadius } from './places';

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
export const ridged = (x, y, octaves) => {
    let sum = 0, amp = 0.5, freq = 1;
    for (let i = 0; i < octaves; i++) {
        const n = 1 - Math.abs(noise(x * freq, y * freq) * 2 - 1);
        sum += n * n * amp;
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
    let h = 0.6 + noise(x * 0.09 + 5, z * 0.09 + 5) * 3.4 + noise(x * 0.3, z * 0.3) * 0.5;
    h = lerp(1.7, h, smooth(r, 9, 17)); // level ground for the house
    h = lerp(lerp(1.7, roadHeight(a), smooth(z, 9, 21)), h, smooth(driveway(x, z), 2, 6));
    h = lerp(roadHeight(a), h, smooth(roadDistance(x, z), 2.2, 8));
    const edge = 37.5 + noise(Math.cos(a) * 3 + 8, Math.sin(a) * 3 + 8) * 5;
    if (r > edge) h -= ((r - edge) * 0.62) ** 2 + (r - edge) * 0.8 - noise(x * 0.5, z * 0.5) * Math.min(2, r - edge);
    return Math.max(h, -19);
};

/* Flat ground used for planting: 0 is in the way of something, 1 is free */
export const freeGround = (x, z, gap = 3.4) => {
    if (roadDistance(x, z) < gap || driveway(x, z) < gap || Math.hypot(x, z) < 12) return false;
    return !PLACES.some((p) => Math.hypot(x - p.x, z - p.z) < 6.5);
};

const paint = (geometry, heightFn, colourFn) => {
    geometry.rotateX(-Math.PI / 2);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightFn(pos.getX(i), pos.getZ(i)));
    geometry.computeVertexNormals();
    const colours = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
        colourFn(c, pos.getX(i), pos.getY(i), pos.getZ(i), geometry.attributes.normal.getY(i));
        c.toArray(colours, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    return geometry;
};

export const hillGeometry = (detail) => {
    const grass = new THREE.Color('#6f9a4a'), moss = new THREE.Color('#3f7443'), dry = new THREE.Color('#b9a95a');
    const earth = new THREE.Color('#d3a577'), rut = new THREE.Color('#b98a5e'), rock = new THREE.Color('#6b6258');
    return paint(new THREE.PlaneGeometry(112, 112, detail, detail), heightAt, (c, x, y, z, slope) => {
        c.copy(moss).lerp(grass, noise(x * 0.16 + 3, z * 0.16)).lerp(dry, smooth(noise(x * 0.3, z * 0.3 + 9), 0.66, 0.95) * 0.6);
        const wobble = noise(x * 0.9, z * 0.9) * 0.7;
        const track = Math.min(roadDistance(x, z), driveway(x, z) + 0.5);
        c.lerp(earth, 1 - smooth(track, 1.9 + wobble, 2.7 + wobble));
        if (track < 1.5 && track > 0.7) c.lerp(rut, 0.55);
        c.lerp(rock, 1 - smooth(slope, 0.55, 0.8));
    });
};

/* A Kanchenjunga-like range on the horizon */
const bump = (x, centre, width) => Math.exp(-(((x - centre) / width) ** 2));
const rangeHeight = (x, z) => {
    const spine = Math.max(0, 1 - Math.abs(z) / 17);
    const peaks = 15 * bump(x, 15, 9) + 10.5 * bump(x, 31, 8) + 9.5 * bump(x, -3, 9) + 8 * bump(x, -24, 13) + 7 * bump(x, 52, 12) + 6 * bump(x, -55, 14) + 3;
    return peaks * spine ** 1.25 * (0.45 + ridged(x * 0.085 + 9, z * 0.085 + 4, 7) * 0.95);
};
export const rangeGeometry = () => {
    const rock = new THREE.Color('#4a6175'), snow = new THREE.Color('#ffffff'), haze = new THREE.Color('#d9dde0');
    return paint(new THREE.PlaneGeometry(190, 36, 210, 44), rangeHeight, (c, x, y, z, slope) => {
        const line = 4 + noise(x * 0.5, z * 0.5) * 3;
        c.copy(rock).lerp(snow, smooth(y, line, line + 1.4) * smooth(slope, 0.24, 0.42));
        c.lerp(haze, 1 - smooth(y, 0.8, 4.2)); // the foot of the range fades into the cloud
    });
};
