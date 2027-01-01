import { freeGround, hash, heightAt, valleyAt } from './land';
import { PLACES } from './places';

/* Where everything grows. The jeep reads the same lists, so a tree you can see is a tree you can hit. */

const tea = PLACES.find((p) => p.id === 'amenities');
const inTea = (x, z) => Math.hypot(x - tea.x * 0.72, z - tea.z * 0.72 + 2) < 8;
const PINE = ['#5a6b44', '#4c5f40', '#66744a', '#435539', '#707c52'];
const LEAF = ['#66783f', '#566a38', '#77854a'];

const scatter = (n, seed, from, to, test, make) => {
    const list = [];
    for (let i = 0; list.length < n && i < n * 14; i++) {
        const a = hash(i, seed) * Math.PI * 2, r = Math.sqrt(from * from + hash(i, seed + 1) * (to * to - from * from));
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (!test(x, z, r)) continue;
        const p = { x, z, turn: a * 7, ...make(list.length, x, z) };
        if (p.room && list.some((q) => Math.hypot(q.x - x, q.z - z) < p.room)) continue;
        p.y ??= heightAt(x, z);
        list.push(p);
    }
    return list;
};

export const plant = (many) => {
    // Fewer trees at the front, so the house stays in view
    const wood = (x, z, r) => freeGround(x, z, 3.6) && !inTea(x, z) && (z < 4 || (Math.abs(x) > 19 && r < 37)) && r < 41;
    const rows = [];
    for (let row = 0; row < 8; row++) {
        for (let i = 0; i < 15; i++) {
            const x = tea.x * 0.72 + (i - 7) * 0.95, z = tea.z * 0.72 - 2 + (row - 3.5) * 1.7;
            if (inTea(x, z) && freeGround(x, z, 3)) rows.push({ x, z, y: heightAt(x, z) + 0.3, s: 0.92 + hash(i, row) * 0.16, tall: 0.8, turn: i * 2, colour: LEAF[(i + row) % 3] });
        }
    }
    return {
        pines: scatter(many ? 120 : 70, 11, 12, 41, wood, (i) => ({ s: 0.75 + hash(i, 4) * 0.75, tall: 0.95 + hash(i, 5) * 0.3, room: 2.1, colour: PINE[i % 5] })),
        slope: scatter(many ? 600 : 300, 91, 42, 108, () => true, (i, x, z) => ({ y: valleyAt(x, z) - 0.3, s: 0.9 + hash(i, 4) * 0.8, tall: 1 + hash(i, 5) * 0.3, colour: PINE[(i + 1) % 5] })),
        bloom: scatter(many ? 15 : 9, 131, 14, 38, (x, z) => freeGround(x, z, 3.4) && !inTea(x, z) && (z < 6 || Math.abs(x) > 15), (i) => ({ s: 0.85 + hash(i, 4) * 0.5, room: 6, colour: '#ffffff' })),
        tea: rows,
        bushes: scatter(many ? 70 : 36, 31, 12, 40, (x, z) => freeGround(x, z, 2.9) && !inTea(x, z), (i) => ({ s: 0.55 + hash(i, 6) * 0.7, tall: 0.85, colour: LEAF[i % 3] })),
        stones: scatter(44, 51, 12, 40, (x, z) => freeGround(x, z, 3), (i) => ({ s: 0.3 + hash(i, 7) ** 2 * 1.3, tall: 0.6 + hash(i, 8) * 0.4, colour: i % 2 ? '#8f8a80' : '#77736b' })),
        flowers: scatter(many ? 420 : 160, 71, 12, 40, (x, z) => freeGround(x, z, 2.6) && !inTea(x, z), (i) => ({ s: 0.7 + hash(i, 8) * 0.6, colour: ['#e9c04a', '#eceadf', '#c85f86', '#8d78c8'][i % 4] })),
        // The low white parapet blocks that line hill roads
        blocks: Array.from({ length: 84 }, (_, i) => {
            const a = (i / 84) * Math.PI * 2, x = Math.cos(a) * 39, z = Math.sin(a) * 39;
            return { x, z, y: heightAt(x, z) + 0.22, turn: -a + (hash(i, 9) - 0.5) * 0.12, s: 1, colour: i % 2 ? '#e4dfd2' : '#3b3a38' };
        }),
    };
};

/* x, z, radius of everything that stops the jeep */
export const solidPlants = ({ pines, bloom, stones }) => [
    ...pines.map((p) => [p.x, p.z, 0.26 * p.s]),
    ...bloom.map((p) => [p.x, p.z, 0.3]),
    ...stones.filter((p) => p.s > 0.7).map((p) => [p.x, p.z, p.s * 0.62]),
];
