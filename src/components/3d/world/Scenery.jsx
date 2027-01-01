import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { freeGround, hash, heightAt, hillGeometry, rangeGeometry } from './land';
import { PLACES } from './places';
import { ORANGE } from './sim';
import Baked from './Baked';

const place = (id) => PLACES.find((p) => p.id === id);
/* Stands at a place, turned to face the middle of the hill */
const Spot = ({ x, z, turn, children }) => <group position={[x, heightAt(x, z), z]} rotation={[0, turn, 0]}>{children}</group>;

const STILL = { still: true };
const Box = ({ size, at, colour, turn }) => (
    <mesh position={at} rotation={turn} userData={STILL}>
        <boxGeometry args={size} />
        <meshLambertMaterial color={colour} />
    </mesh>
);

export const Hill = ({ detail }) => {
    const hill = useMemo(() => hillGeometry(detail), [detail]);
    const range = useMemo(() => rangeGeometry(), []);
    useEffect(() => () => hill.dispose(), [hill]);
    useEffect(() => () => range.dispose(), [range]);
    return (
        <>
            <mesh geometry={hill} receiveShadow><meshLambertMaterial vertexColors /></mesh>
            <mesh geometry={range} position={[-12, -16, -165]} scale={[2.9, 3.1, 2.4]}><meshLambertMaterial vertexColors flatShading /></mesh>
        </>
    );
};

/* Trees standing between the camera and the jeep duck down, so the driver is never lost */
const Pines = ({ geometry, spots, sim }) => {
    const ref = useRef();
    const o = useMemo(() => new THREE.Object3D(), []);
    const size = useRef(null);
    const put = (p, i, k) => {
        o.position.set(p.x, p.y, p.z);
        o.rotation.set(0, p.turn, 0);
        o.scale.set(p.s * (0.6 + k * 0.4), p.s * p.tall * k, p.s * (0.6 + k * 0.4));
        o.updateMatrix();
        ref.current.setMatrixAt(i, o.matrix);
    };
    useLayoutEffect(() => {
        const c = new THREE.Color();
        size.current = spots.map(() => 1);
        spots.forEach((p, i) => { put(p, i, 1); ref.current.setColorAt(i, c.set(p.colour)); });
        ref.current.instanceMatrix.needsUpdate = true;
        ref.current.instanceColor.needsUpdate = true;
    });
    useFrame((_, dt) => {
        const s = sim.current, ease = 1 - Math.exp(-dt * 7);
        let changed = false;
        spots.forEach((p, i) => {
            const ahead = p.z - s.z;
            const wanted = s.driving && ahead > 0.5 && ahead < 21 && Math.abs(p.x - s.x) < 4 + ahead * 0.12 ? 0.16 : 1;
            if (Math.abs(size.current[i] - wanted) < 0.004) return;
            size.current[i] += (wanted - size.current[i]) * ease;
            put(p, i, size.current[i]);
            changed = true;
        });
        if (changed) ref.current.instanceMatrix.needsUpdate = true;
    });
    useEffect(() => () => geometry.dispose(), [geometry]);
    return (
        <instancedMesh ref={ref} args={[geometry, undefined, spots.length]} castShadow receiveShadow frustumCulled={false}>
            <meshLambertMaterial flatShading />
        </instancedMesh>
    );
};

/* Scatter one geometry many times. spots: {x, y, z, s, turn, colour} */
const Many = ({ geometry, spots, material = {}, shadow = true }) => {
    const ref = useRef();
    useLayoutEffect(() => {
        const o = new THREE.Object3D(), c = new THREE.Color();
        spots.forEach((p, i) => {
            o.position.set(p.x, p.y, p.z);
            o.rotation.set(0, p.turn || 0, 0);
            o.scale.set(p.s, p.s * (p.tall || 1), p.s);
            o.updateMatrix();
            ref.current.setMatrixAt(i, o.matrix);
            ref.current.setColorAt(i, c.set(p.colour));
        });
        ref.current.instanceMatrix.needsUpdate = true;
        ref.current.instanceColor.needsUpdate = true;
    }, [spots]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    return (
        <instancedMesh ref={ref} args={[geometry, undefined, spots.length]} castShadow={shadow} receiveShadow frustumCulled={false}>
            <meshLambertMaterial flatShading {...material} />
        </instancedMesh>
    );
};

const merge = (parts) => {
    const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
    const merged = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) {
        const all = new Float32Array(flat.reduce((n, g) => n + g.attributes[name].array.length, 0));
        flat.reduce((at, g) => { all.set(g.attributes[name].array, at); return at + g.attributes[name].array.length; }, 0);
        merged.setAttribute(name, new THREE.BufferAttribute(all, 3));
    }
    return merged;
};

const GREENS = ['#2f6b4a', '#26583f', '#3c7a4c', '#1f4f42', '#4b8a50'];
const tea = place('amenities');
const inTea = (x, z) => Math.hypot(x - tea.x * 0.72, z - tea.z * 0.72 + 2) < 8;

export const Plants = ({ many, sim }) => {
    const pine = useMemo(() => merge([
        new THREE.CylinderGeometry(0.14, 0.2, 0.9, 6).translate(0, 0.45, 0),
        new THREE.ConeGeometry(1.15, 1.5, 8).translate(0, 1.5, 0),
        new THREE.ConeGeometry(0.9, 1.35, 8).translate(0, 2.35, 0),
        new THREE.ConeGeometry(0.6, 1.25, 8).translate(0, 3.2, 0),
    ]), []);
    const bush = useMemo(() => new THREE.IcosahedronGeometry(0.62, 1).scale(1, 0.72, 1), []);
    const stone = useMemo(() => new THREE.DodecahedronGeometry(0.6, 0).scale(1, 0.7, 0.9), []);
    const petal = useMemo(() => new THREE.IcosahedronGeometry(0.13, 0), []);
    const { pines, bushes, stones, petals } = useMemo(() => {
        const scatter = (n, seed, test, make) => {
            const list = [];
            for (let i = 0; list.length < n && i < n * 12; i++) {
                const a = hash(i, seed) * Math.PI * 2, r = 8 + Math.sqrt(hash(i, seed + 1)) * 32;
                const x = Math.cos(a) * r, z = Math.sin(a) * r;
                if (test(x, z, r)) list.push({ x, z, y: heightAt(x, z), turn: a * 7, ...make(i) });
            }
            return list;
        };
        // Fewer trees at the front, so the house stays in view
        const wood = (x, z, r) => freeGround(x, z, 4.2) && !inTea(x, z) && (z < 6 || r > 31 || Math.abs(x) > 18);
        const rows = [];
        for (let row = 0; row < 8; row++) {
            for (let i = 0; i < 12; i++) {
                const x = tea.x * 0.72 + (i - 5.5) * 1.15, z = tea.z * 0.72 - 2 + (row - 3.5) * 1.5;
                if (inTea(x, z) && freeGround(x, z, 3)) rows.push({ x, z, y: heightAt(x, z) + 0.25, s: 0.95 + hash(i, row) * 0.15, turn: i, colour: hash(i, row) > 0.5 ? '#5f9e3f' : '#4f8d3a' });
            }
        }
        return {
            pines: scatter(many ? 190 : 110, 11, wood, (i) => ({ s: 0.8 + hash(i, 4) * 0.9, tall: 0.95 + hash(i, 5) * 0.35, colour: GREENS[i % 5] })),
            bushes: [...rows, ...scatter(40, 31, (x, z) => freeGround(x, z, 3) && !inTea(x, z), (i) => ({ s: 0.6 + hash(i, 6) * 0.7, colour: GREENS[(i + 2) % 5] }))],
            stones: scatter(34, 51, (x, z) => freeGround(x, z, 3), (i) => ({ s: 0.35 + hash(i, 7), colour: i % 2 ? '#a49a8c' : '#877e74' })),
            petals: scatter(many ? 240 : 110, 71, (x, z) => freeGround(x, z, 2.9) && !inTea(x, z), (i) => ({ s: 0.7 + hash(i, 8), colour: ['#f4c443', '#f2f0e6', '#d8668c', '#e78238'][i % 4] })).map((p) => ({ ...p, y: p.y + 0.16 })),
        };
    }, [many]);
    return (
        <>
            <Pines geometry={pine} spots={pines} sim={sim} />
            <Many geometry={bush} spots={bushes} />
            <Many geometry={stone} spots={stones} />
            <Many geometry={petal} spots={petals} shadow={false} />
        </>
    );
};

const prism = (w, h, d) => {
    const shape = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    return new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
};
const Roof = ({ w, h, d, at, colour = '#b5402c', turn }) => {
    const geometry = useMemo(() => prism(w, h, d), [w, h, d]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    return <mesh geometry={geometry} position={at} rotation={turn} userData={STILL}><meshLambertMaterial color={colour} flatShading /></mesh>;
};

/* The homestay: cream walls, maroon roof, three floors of balconies, lit windows at night */
export const House = ({ env }) => {
    const panes = useRef([]), lamp = useRef();
    useFrame(() => {
        const n = env.current.night;
        panes.current.forEach((m) => { m.emissiveIntensity = 0.12 + n * 1.9; });
        lamp.current.intensity = n * 70;
        lamp.current.visible = n > 0.01; // by day it would cost time and light nothing
    });
    let count = 0;
    const pane = (x, y, z, w = 1.1, h = 1.3, side = false) => {
        const i = count++;
        return (
            <group key={i} position={[x, y, z]} rotation={[0, side ? Math.PI / 2 : 0, 0]}>
                <Box size={[w + 0.24, h + 0.24, 0.1]} at={[0, 0, 0]} colour="#7a4a2c" />
                <mesh position={[0, 0, side && x < 0 ? -0.06 : 0.06]}>
                    <boxGeometry args={[w, h, 0.04]} />
                    <meshLambertMaterial ref={(m) => { if (m) panes.current[i] = m; }} color="#8fb3bd" emissive="#ffb45c" />
                </mesh>
                <Box size={[0.07, h, 0.16]} at={[0, 0, 0]} colour="#7a4a2c" />
            </group>
        );
    };
    return (
        <group position={[0, heightAt(0, 0), 0]}><Baked>
            <Box size={[12, 0.7, 9]} at={[0, 0.1, 0]} colour="#8d8377" />
            {[1.9, 4.75, 7.6].map((y) => <Box key={y} size={[10.6, 2.85, 7.2]} at={[0, y, 0]} colour="#ffe9c6" />)}
            {[3.3, 6.15].map((y) => <Box key={y} size={[10.9, 0.24, 7.5]} at={[0, y, 0]} colour="#8a4a35" />)}
            <Roof w={9.8} h={2.2} d={12.6} at={[0, 8.95, 0]} turn={[0, Math.PI / 2, 0]} colour="#86301f" />
            <Box size={[3.8, 2.85, 1]} at={[-2.9, 7.6, 3.9]} colour="#ffe9c6" />
            <Roof w={5.2} h={1.75} d={5} at={[-2.9, 8.95, 2.6]} colour="#933a28" />
            {[3.35, 6.2].map((y) => (
                <group key={y} position={[0, y, 0]}>
                    <Box size={[10.9, 0.22, 2]} at={[0, 0, 4.4]} colour="#8a5632" />
                    <Box size={[10.9, 0.13, 0.13]} at={[0, 0.98, 5.3]} colour="#6e3526" />
                    {Array.from({ length: 22 }, (_, i) => <Box key={i} size={[0.09, 0.9, 0.09]} at={[-5.3 + i * 0.505, 0.55, 5.3]} colour="#8d4634" />)}
                    {[-4.2, -1.4, 1.6, 4.4].map((x, i) => <Box key={x} size={[0.9, 0.3, 0.34]} at={[x, 0.3, 5.5]} colour={i % 2 ? '#d8668c' : '#e78238'} />)}
                </group>
            ))}
            {[-5.3, 0, 5.3].map((x) => <Box key={x} size={[0.24, 6.2, 0.24]} at={[x, 3.3, 5.2]} colour="#8a4a35" />)}
            <Box size={[1.5, 2.2, 0.12]} at={[0, 1.5, 3.64]} colour="#1f6f68" />
            <Box size={[2.6, 0.24, 1.6]} at={[0, 0.3, 5]} colour="#a89d8e" />
            {[1.9, 4.75].map((y) => [-3.9, -2.1, 2.1, 3.9].map((x) => pane(x, y, 3.62)))}
            {pane(0, 4.75, 3.62)}{pane(-3.7, 7.7, 4.42)}{pane(-2.1, 7.7, 4.42)}{pane(0.8, 7.7, 3.62)}{pane(2.5, 7.7, 3.62)}{pane(4.2, 7.7, 3.62)}
            {[1.9, 4.75, 7.6].map((y) => [-1.8, 1.2].map((z) => [5.33, -5.33].map((x) => pane(x, y, z, 1.1, 1.3, true))))}
            <pointLight ref={lamp} position={[0, 3, 7]} color="#ffb066" distance={18} decay={1.7} />
        </Baked></group>
    );
};

const signTexture = (text) => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 176;
    const g = c.getContext('2d');
    g.fillStyle = '#15463f'; g.fillRect(0, 0, 512, 176);
    g.strokeStyle = '#e9c98a'; g.lineWidth = 7; g.strokeRect(14, 14, 484, 148);
    g.fillStyle = '#fff6e4'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 104px "Cormorant Garamond", Georgia, serif';
    g.fillText(text, 256, 92);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
};
/* Signs always face the camera's side of the hill, so they can be read from anywhere */
const Sign = ({ spot }) => {
    const [map, setMap] = useState(null);
    useEffect(() => {
        let live = true, made;
        Promise.resolve(document.fonts?.load('600 104px "Cormorant Garamond"')).catch(() => {}).then(() => { if (live) { made = signTexture(spot.sign); setMap(made); } });
        return () => { live = false; made?.dispose(); };
    }, [spot]);
    const x = spot.x + (spot.id === 'booking' ? -4.6 : 4.3), z = spot.z - 1;
    return (
        <Spot x={x} z={z} turn={-0.12}>
            {[-1.1, 1.1].map((px) => <Box key={px} size={[0.16, 2.6, 0.16]} at={[px, 1.2, 0]} colour="#7a4a2c" />)}
            <Box size={[3.1, 1.14, 0.14]} at={[0, 2.1, 0.06]} colour="#7a4a2c" />
            {map && <mesh position={[0, 2.1, 0.14]}><planeGeometry args={[2.94, 1.01]} /><meshLambertMaterial map={map} emissive="#fff" emissiveMap={map} emissiveIntensity={0.18} /></mesh>}
        </Spot>
    );
};

const Ring = ({ spot, sim }) => {
    const ref = useRef();
    const geometry = useMemo(() => {
        const g = new THREE.RingGeometry(spot.radius - 0.32, spot.radius, 64, 1).rotateX(-Math.PI / 2);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, heightAt(spot.x + p.getX(i), spot.z + p.getZ(i)) + 0.13);
        return g;
    }, [spot]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    useFrame(({ clock }, dt) => {
        const s = sim.current, here = s.place === spot.id;
        const wanted = !s.driving ? 0 : here ? 0.95 : 0.45 + Math.sin(clock.elapsedTime * 3) * 0.2;
        ref.current.opacity += (wanted - ref.current.opacity) * (1 - Math.exp(-dt * 6));
    });
    return <mesh geometry={geometry} position={[spot.x, 0, spot.z]}><meshBasicMaterial ref={ref} color="#ffe7b0" transparent opacity={0} depthWrite={false} /></mesh>;
};

const Stupa = () => (
    <>
        <Box size={[4, 0.6, 4]} at={[0, 0.3, 0]} colour="#f4efe4" />
        <Box size={[3.1, 0.6, 3.1]} at={[0, 0.9, 0]} colour="#fbf7ee" />
        <mesh userData={STILL} position={[0, 1.2, 0]}><sphereGeometry args={[1.35, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshLambertMaterial color="#fffaf0" /></mesh>
        <Box size={[0.8, 0.7, 0.8]} at={[0, 2.8, 0]} colour="#e2ae45" />
        <mesh userData={STILL} position={[0, 4.05, 0]}><coneGeometry args={[0.48, 1.8, 12]} /><meshLambertMaterial color="#e2ae45" /></mesh>
        <mesh userData={STILL} position={[0, 5.1, 0]}><sphereGeometry args={[0.17, 12, 8]} /><meshLambertMaterial color="#e2ae45" /></mesh>
    </>
);

const FLAG = ['#2f6fb3', '#f6f1e6', '#c8382b', '#3b8a4b', '#efbf3c'];
/* Strings of prayer flags between two points, moving in the wind */
const Flags = ({ lines }) => {
    const ref = useRef();
    const { spots, geometry, ropes } = useMemo(() => {
        const list = [], cords = [];
        lines.forEach(([a, b, n], l) => {
            const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), sag = A.distanceTo(B) * 0.12;
            const at = (t) => new THREE.Vector3().lerpVectors(A, B, t).add(new THREE.Vector3(0, -Math.sin(t * Math.PI) * sag, 0));
            for (let i = 0; i < n; i++) list.push({ p: at((i + 0.5) / n), turn: Math.atan2(-(B.z - A.z), B.x - A.x), colour: FLAG[i % 5], phase: l * 2 + i * 0.5 });
            cords.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => at(i / 8))), 16, 0.025, 4));
        });
        return { spots: list, geometry: new THREE.PlaneGeometry(0.44, 0.5).translate(0, -0.26, 0), ropes: merge(cords) };
    }, [lines]);
    useEffect(() => () => { geometry.dispose(); ropes.dispose(); }, [geometry, ropes]);
    useLayoutEffect(() => {
        const c = new THREE.Color();
        spots.forEach((s, i) => ref.current.setColorAt(i, c.set(s.colour)));
        ref.current.instanceColor.needsUpdate = true;
    }, [spots]);
    const o = useMemo(() => new THREE.Object3D(), []);
    useFrame(({ clock }) => {
        const t = clock.elapsedTime;
        spots.forEach((s, i) => {
            o.position.copy(s.p);
            o.rotation.set(Math.sin(t * 2.4 + s.phase) * 0.4 + 0.15, s.turn, Math.sin(t * 1.7 + s.phase) * 0.06, 'YXZ');
            o.updateMatrix();
            ref.current.setMatrixAt(i, o.matrix);
        });
        ref.current.instanceMatrix.needsUpdate = true;
    });
    return (
        <>
            <mesh geometry={ropes}><meshLambertMaterial color="#6b5a48" /></mesh>
            <instancedMesh ref={ref} args={[geometry, undefined, spots.length]} castShadow frustumCulled={false}>
                <meshLambertMaterial side={THREE.DoubleSide} />
            </instancedMesh>
        </>
    );
};

const Bonfire = ({ env }) => {
    const flames = useRef([]);
    const [halo] = useState(() => ({ a: { value: 0 } }));
    const glow = useRef(halo.a);
    useFrame(({ clock }) => {
        const t = clock.elapsedTime, flicker = 0.8 + Math.sin(t * 11) * 0.12 + Math.sin(t * 17.3) * 0.08;
        glow.current.value = env.current.night * 0.5 * flicker;
        flames.current.forEach((f, i) => { f.scale.set(1, 0.8 + Math.sin(t * 9 + i * 2) * 0.25, 1); f.rotation.y = t * (i + 1); });
    });
    return (
        <>
            {[0, 1, 2].map((i) => <mesh key={i} userData={STILL} rotation={[0, i * 1.05, Math.PI / 2 - 0.2]} position={[0, 0.2, 0]} castShadow><cylinderGeometry args={[0.13, 0.13, 1.5, 7]} /><meshLambertMaterial color="#5d3a22" /></mesh>)}
            {[[0.42, 1.3, '#ff8a2b'], [0.26, 0.9, '#ffd25e']].map(([r, h, c], i) => <mesh key={c} ref={(m) => { if (m) flames.current[i] = m; }} position={[0, 0.3 + h / 2, 0]}><coneGeometry args={[r, h, 7]} /><meshBasicMaterial color={c} toneMapped={false} /></mesh>)}
            {[0.6, 2.2, 3.8, 5.4].map((a) => <mesh key={a} userData={STILL} position={[Math.cos(a) * 1.9, 0.22, Math.sin(a) * 1.9]} castShadow><cylinderGeometry args={[0.36, 0.4, 0.5, 10]} /><meshLambertMaterial color="#9a6b45" /></mesh>)}
            <mesh position={[0, 1, 0]}><sphereGeometry args={[2.3, 20, 12]} /><shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} uniforms={halo}
                vertexShader="varying vec3 n, v; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }"
                fragmentShader="varying vec3 n, v; uniform float a; void main(){ gl_FragColor = vec4(1.0, 0.5, 0.16, pow(max(dot(n, v), 0.0), 2.5) * a); }" /></mesh>
        </>
    );
};

const Oranges = ({ sim }) => {
    const ref = useRef();
    const o = useMemo(() => new THREE.Object3D(), []);
    useFrame(() => {
        sim.current.oranges.forEach((b, i) => {
            o.position.copy(b.p);
            o.quaternion.copy(b.q);
            o.updateMatrix();
            ref.current.setMatrixAt(i, o.matrix);
        });
        ref.current.instanceMatrix.needsUpdate = true;
    });
    return <instancedMesh ref={ref} args={[undefined, undefined, 30]} castShadow frustumCulled={false}><icosahedronGeometry args={[ORANGE, 2]} /><meshLambertMaterial color="#f0801f" flatShading /></instancedMesh>;
};

/* Landmarks sit just beyond (or, for the bonfire, inside) the ring you park in */
const beyond = (id, extra) => {
    const p = place(id), r = Math.hypot(p.x, p.z), k = (r + extra) / r;
    return { x: p.x * k, z: p.z * k, turn: Math.atan2(-p.x, -p.z) };
};

export const Landmarks = ({ env, sim }) => {
    const reviews = beyond('reviews', 3.4);
    const flags = useMemo(() => {
        const s = beyond('reviews', 3.4), y = heightAt(s.x, s.z), top = [s.x, y + 4.9, s.z];
        const ground = (x, z, h) => [x, heightAt(x, z) + h, z];
        const porch = heightAt(0, 0) + 8.7;
        return [
            [top, ground(s.x - 9, s.z + 2, 2.4), 16], [top, ground(s.x + 9, s.z + 2, 2.4), 16], [top, ground(s.x - 5.5, s.z + 6.5, 2.4), 13], [top, ground(s.x + 5.5, s.z + 6.5, 2.4), 13],
            [[-5.3, porch, 4], ground(-11, 13, 3.4), 15], [[5.3, porch, 4], ground(11, 13, 3.4), 15],
        ];
    }, []);
    const posts = flags.map((f) => f[1]);
    const view = beyond('gallery', 3.4), post = beyond('contact', 3.4), stall = beyond('booking', 3.4), fire = beyond('amenities', -4.6);
    return (
        <Baked>
            {PLACES.map((p) => <group key={p.id}><Sign spot={p} /><Ring spot={p} sim={sim} /></group>)}
            <Spot {...reviews}><Stupa /></Spot>
            <Flags lines={flags} />
            {posts.map(([x, y, z]) => <Box key={`${x}${z}`} size={[0.14, 4.4, 0.14]} at={[x, y - 2.1, z]} colour="#7a4a2c" />)}
            <Spot {...view}>
                <Box size={[5, 0.25, 3]} at={[0, 0.5, -0.6]} colour="#9a6239" />
                {[-2.4, 0, 2.4].map((x) => <Box key={x} size={[0.14, 1.4, 0.14]} at={[x, 1.1, -2]} colour="#7a4a2c" />)}
                <Box size={[5, 0.13, 0.13]} at={[0, 1.75, -2]} colour="#7a4a2c" />
                <Box size={[1.5, 1, 0.8]} at={[0, 2.35, -0.5]} colour="#25343a" />
                <mesh userData={STILL} position={[0, 2.35, 0.1]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.42, 0.42, 0.7, 20]} /><meshLambertMaterial color="#d9a441" /></mesh>
                {[-0.5, 0, 0.5].map((x) => <Box key={x} size={[0.09, 1.5, 0.09]} at={[x, 1.2, x ? -0.2 : -0.9]} turn={[x ? -0.15 : 0.2, 0, x * 0.4]} colour="#4a3526" />)}
            </Spot>
            <Spot {...post}>
                <mesh userData={STILL} position={[0, 1.5, 0]}><cylinderGeometry args={[0.95, 0.95, 2.6, 24]} /><meshLambertMaterial color="#c5321f" /></mesh>
                <mesh userData={STILL} position={[0, 2.85, 0]}><cylinderGeometry args={[0.95, 1.15, 0.28, 24]} /><meshLambertMaterial color="#a82617" /></mesh>
                <mesh userData={STILL} position={[0, 2.95, 0]}><sphereGeometry args={[0.95, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshLambertMaterial color="#c5321f" /></mesh>
                <mesh userData={STILL} position={[0, 0.2, 0]}><cylinderGeometry args={[1.05, 1.05, 0.5, 24]} /><meshLambertMaterial color="#25231f" /></mesh>
                <Box size={[1, 0.14, 0.1]} at={[0, 2.35, 0.93]} colour="#1d1512" />
                <Box size={[0.8, 0.62, 0.06]} at={[0, 1.6, 0.94]} colour="#f6efe1" />
            </Spot>
            <Spot {...stall}>
                <Box size={[3.4, 1.1, 1.3]} at={[0, 0.7, 0]} colour="#9a6239" />
                {[[-1.6, 0.6], [1.6, 0.6], [-1.6, -0.6], [1.6, -0.6]].map(([x, z]) => <Box key={`${x}${z}`} size={[0.13, 3, 0.13]} at={[x, 1.5, z]} colour="#7a4a2c" />)}
                {Array.from({ length: 6 }, (_, i) => <Box key={i} size={[0.66, 0.1, 2.5]} at={[-1.65 + i * 0.66, 3.05, 0.2]} turn={[0.22, 0, 0]} colour={i % 2 ? '#f6efe1' : '#e07b2a'} />)}
            </Spot>
            <Spot {...fire}><Bonfire env={env} /></Spot>
            <Oranges sim={sim} />
        </Baked>
    );
};

/* Soft clouds lying round the hill */
export const Clouds = ({ many }) => {
    const group = useRef();
    const puff = useMemo(() => new THREE.SphereGeometry(1, 12, 6), []);
    const spots = useMemo(() => {
        const list = [];
        for (let i = 0; i < (many ? 46 : 28); i++) {
            const a = (i / (many ? 46 : 28)) * Math.PI * 2, r = 50 + hash(i, 1) * 52;
            for (let j = 0; j < 5; j++) {
                list.push({ x: Math.cos(a) * r + (j - 2) * 4.2 + hash(i, j) * 2, y: -11 + hash(i, 2) * 3 + hash(j, i) * 1.6, z: Math.sin(a) * r + (hash(j, i + 4) - 0.5) * 6, s: 3.4 + hash(i, j + 9) * 3.6 - Math.abs(j - 2) * 0.7, tall: 0.62, colour: '#ffffff' });
            }
        }
        return list;
    }, [many]);
    useFrame((_, dt) => { group.current.rotation.y += Math.min(dt, 0.05) * 0.006; });
    return <group ref={group}><Many geometry={puff} spots={spots} shadow={false} material={{ flatShading: false, emissive: '#8a9aa6', emissiveIntensity: 0.25 }} /></group>;
};

