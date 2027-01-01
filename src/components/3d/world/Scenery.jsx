import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { grassColour, hash, heightAt, hillGeometry, offRoad, rangeGeometry, valleyGeometry } from './land';
import { PLACES } from './places';
import { ORANGE } from './sim';
import Baked from './Baked';
import { branchTexture, foliage, leafTexture, puffTexture, shared, textured, WORN } from './textures';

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

/* Grass, and a dirt track with two worn ruts, drawn by distance from the road */
const GROUND = `vec4 g1 = texture2D(grain, vW.xz * 0.045), g2 = texture2D(grain, vW.xz * 0.31), g3 = texture2D(grain, vW.xz * 1.3);
    float a = atan(vW.z, vW.x), d = abs(length(vW.xz) - (25.0 + 3.4 * sin(a * 2.0 + 0.6) + 1.8 * cos(a * 3.0)));
    if (vW.z > 5.0 && vW.z < 25.0) d = min(d, abs(vW.x));
    float rut = d;
    for (int i = 0; i < 6; i++) d = min(d, max(0.0, length(vW.xz - stops[i]) - 2.0));
    d = min(d, max(0.0, max(abs(vW.x) - 6.4, abs(vW.z - 0.6) - 6.0)) + 1.2);
    float track = 1.0 - smoothstep(1.7, 2.9, d + (g2.r - 0.5) * 2.2 + (g3.r - 0.5) * 0.9);
    float worn = 1.0 - smoothstep(0.1, 0.5, abs(rut - 0.78) + (g2.g - 0.5) * 0.3);
    float middle = track * (1.0 - smoothstep(0.1, 0.5, rut + (g3.r - 0.5) * 0.7));
    vec3 grass = diffuseColor.rgb * (0.5 + g1.r * 0.5 + g2.r * 0.35 + (g3.g - 0.5) * 0.5);
    vec3 earth = mix(vec3(0.33, 0.235, 0.15), vec3(0.47, 0.36, 0.25), g2.r) * (0.62 + g3.r * 0.5 + g1.r * 0.2);
    earth = mix(earth, earth * 0.72, worn * 0.8);
    earth = mix(earth, vec3(0.5, 0.47, 0.42), smoothstep(0.66, 0.8, g3.g) * 0.6);
    diffuseColor.rgb = mix(grass, earth, track * (1.0 - middle * 0.6));
    vec2 b = (g3.ba - 0.5) * 0.8 + (g2.ba - 0.5) * 0.5;
    bump = vec3(b.x, 0.0, b.y) * (1.0 - smoothstep(25.0, 90.0, length(vViewPosition)));`;
const WOODS = `vec4 g1 = texture2D(grain, vW.xz * 0.012), g2 = texture2D(grain, vW.xz * 0.075), g3 = texture2D(grain, vW.xz * 0.24);
    diffuseColor.rgb *= 0.35 + g1.r * 0.5 + g2.r * 0.55 + (g3.r - 0.5) * 0.7;
    bump = vec3((g2.b - 0.5) * 1.5 + (g3.b - 0.5) * 1.2, 0.0, (g2.a - 0.5) * 1.5 + (g3.a - 0.5) * 1.2);`;
const PEAKS = `vec4 g1 = texture2D(grain, vec2(vW.x * 0.006, vW.y * 0.011)), g2 = texture2D(grain, vec2(vW.x * 0.023, vW.y * 0.034));
    diffuseColor.rgb *= 0.8 + g1.r * 0.2 + g2.r * 0.22;
    bump = vec3((g1.b - 0.5) * 1.1 + (g2.b - 0.5) * 0.8, (g1.a - 0.5) * 0.7 + (g2.a - 0.5) * 0.5, 0.0);`;

const useThrowaway = (...things) => useEffect(() => () => things.forEach((t) => t.dispose()), things); // eslint-disable-line react-hooks/exhaustive-deps

export const Land = ({ detail }) => {
    const hill = useMemo(() => hillGeometry(detail), [detail]);
    const valley = useMemo(() => valleyGeometry(detail, Math.round(detail * 0.4)), [detail]);
    const range = useMemo(() => rangeGeometry(Math.round(detail * 1.9), Math.round(detail * 0.3)), [detail]);
    const ground = useMemo(() => textured(new THREE.MeshLambertMaterial({ vertexColors: true }), GROUND, {
        head: 'uniform vec2 stops[6];', uniforms: { stops: { value: PLACES.map((p) => new THREE.Vector2(p.x, p.z)) } },
    }), []);
    const woods = useMemo(() => textured(new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }), WOODS, { air: 0.0031 }), []);
    const peaks = useMemo(() => textured(new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }), PEAKS, { air: 0.0009 }), []);
    useThrowaway(hill, valley, range, ground, woods, peaks);
    return (
        <>
            <mesh geometry={hill} material={ground} receiveShadow />
            <mesh geometry={valley} material={woods} />
            <mesh geometry={range} material={peaks} position={[-60, -22, -560]} scale={[8.4, 7, 5]} />
        </>
    );
};

/* Scatter one geometry many times. spots: {x, y, z, s, turn, colour} */
const Many = ({ geometry, material, spots, shadow = true, share = 1 }) => {
    const ref = useRef();
    useLayoutEffect(() => { ref.current.count = Math.round(spots.length * share); }, [spots, share]);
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
    return <instancedMesh ref={ref} args={[geometry, material, spots.length]} castShadow={shadow} receiveShadow frustumCulled={false} />;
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

/* A heap of flat cards, each {at, along, across, w, h, shade}: along is the card's own "up" */
const cards = (list, normalAt) => {
    const position = [], normal = [], uv = [], color = [], index = [];
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    list.forEach(({ at, along, across, w, h, shade }, k) => {
        [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]].forEach(([u, v]) => {
            p.copy(at).addScaledVector(across, u * w).addScaledVector(along, v * h);
            normalAt(n, p);
            position.push(p.x, p.y, p.z); normal.push(n.x, n.y, n.z); uv.push(u + 0.5, v);
            color.push(...shade.map((c) => c * (0.55 + v * 0.45)));
        });
        index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 1, k * 4 + 3, k * 4 + 2);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setIndex(index);
    return g;
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pineCrown = (layers, around) => {
    const list = [], top = 5.9;
    for (let i = 0; i < layers; i++) {
        const t = i / layers, level = 0.95 + t * (top - 1.3), reach = 1.75 * (1 - t) ** 0.85 + 0.25;
        for (let j = 0; j < around; j++) {
            const a = (j / around) * Math.PI * 2 + i * 1.9 + hash(i, j) * 0.5, droop = -0.38 + t * 0.75 + hash(j, i) * 0.4, y = level + (hash(i * 3, j) - 0.5) * 0.45;
            const along = V(Math.cos(a) * Math.cos(droop), Math.sin(droop), Math.sin(a) * Math.cos(droop)), k = 0.55 + t * 0.5;
            list.push({ at: V(0, y, 0), along, across: V(-Math.sin(a), 0.25, Math.cos(a)), w: reach * 0.8, h: reach * (0.7 + hash(i, j + 9) * 0.45), shade: [k, k, k] });
        }
    }
    for (const a of [0, 1.57]) list.push({ at: V(0, top - 1.15, 0), along: V(0, 1, 0), across: V(Math.cos(a), 0, Math.sin(a)), w: 0.6, h: 1.25, shade: [1, 1, 1] });
    return cards(list, (n, p) => n.set(p.x, 0.75, p.z).normalize());
};
const leafBall = (count, radius, size, centre, shade) => {
    const list = [], c = V(0, centre, 0);
    for (let i = 0; i < count; i++) {
        const u = hash(i, 21) * 2 - 1, a = hash(i, 22) * 6.283, r = Math.sqrt(1 - u * u), out = V(Math.cos(a) * r, Math.abs(u) * 0.9 - 0.12, Math.sin(a) * r);
        const along = V(hash(i, 23) - 0.5, hash(i, 24) - 0.1, hash(i, 25) - 0.5).normalize(), across = new THREE.Vector3().crossVectors(along, out).normalize();
        list.push({ at: out.multiplyScalar(radius * (0.55 + hash(i, 26) * 0.45)).add(c).addScaledVector(along, -size / 2), along, across, w: size, h: size, shade: shade(i) });
    }
    return cards(list, (n, p) => n.subVectors(p, c).add(V(0, 0.45 * radius, 0)).normalize());
};
const tuft = () => {
    const position = [], normal = [], color = [];
    for (let i = 0; i < 7; i++) {
        const a = hash(i, 41) * 6.283, x = (hash(i, 42) - 0.5) * 0.42, z = (hash(i, 43) - 0.5) * 0.42, h = 0.2 + hash(i, 44) * 0.24, w = 0.022;
        const bx = Math.cos(a) * w, bz = Math.sin(a) * w, lx = (hash(i, 45) - 0.5) * 0.24, lz = (hash(i, 46) - 0.5) * 0.24;
        position.push(x - bx, -0.03, z - bz, x + bx, -0.03, z + bz, x + lx, h, z + lz);
        normal.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
        color.push(0.5, 0.5, 0.45, 0.5, 0.5, 0.45, 1.5, 1.45, 1.05);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    return g;
};
const boulder = () => {
    const g = new THREE.IcosahedronGeometry(0.6, 3), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const k = 0.8 + 0.2 * Math.sin(v.x * 6 + 1) * Math.cos(v.z * 7) + 0.16 * Math.sin(v.y * 9 + v.x * 4);
        // Cut flat in places, the way rock breaks
        v.multiplyScalar(k); v.x = Math.min(v.x, 0.42); v.z = Math.max(v.z, -0.4); v.y = Math.min(v.y, 0.36);
        p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
};

const meadow = (n) => {
    const list = [], c = new THREE.Color();
    for (let i = 0; i < n; i++) {
        const a = hash(i, 301) * 6.283, r = 7 + Math.sqrt(hash(i, 302)) * 33, x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (offRoad(x, z) < hash(i, 303) * 0.9 - 0.25 || (Math.abs(x) < 7 && Math.abs(z) < 7) || PLACES.some((p) => Math.hypot(x - p.x, z - p.z) < 2.9)) continue;
        list.push({ x, z, y: heightAt(x, z), s: 0.7 + hash(i, 304) * 0.9, turn: a * 9, colour: `#${grassColour(c, x, z).multiplyScalar(1.15).getHexString()}` });
    }
    return list;
};

export const Plants = ({ many, lists, lush }) => {
    const shapes = useMemo(() => ({
        pine: pineCrown(many ? 15 : 10, 7), far: pineCrown(7, 4), trunk: new THREE.CylinderGeometry(0.05, 0.2, 4.6, 8).translate(0, 2.2, 0),
        bush: leafBall(20, 0.62, 0.55, 0.3, (i) => { const k = 0.7 + hash(i, 1) * 0.35; return [k, k, k]; }),
        crown: leafBall(many ? 84 : 50, 1.55, 0.8, 2.75, (i) => (hash(i, 2) < 0.36 ? [0.62, 0.07 + hash(i, 3) * 0.06, 0.13] : [0.17, 0.235, 0.1])),
        stem: new THREE.CylinderGeometry(0.1, 0.19, 2.4, 7).translate(0, 1.15, 0),
        rock: boulder(), block: new THREE.BoxGeometry(0.34, 0.62, 1.55), grass: tuft(),
        petal: new THREE.IcosahedronGeometry(0.055, 0).scale(1, 0.55, 1).translate(0, 0.3, 0),
    }), [many]);
    const skins = useMemo(() => {
        const branch = branchTexture(), leaf = leafTexture();
        return {
            branch, leaf,
            needles: foliage({ map: branch, sway: 0.035, glow: 0.34 }), leaves: foliage({ map: leaf, sway: 0.05, glow: 0.3 }), grass: foliage({ sway: 4, glow: 0.12 }),
            bark: textured(new THREE.MeshLambertMaterial(), WORN), stone: textured(new THREE.MeshLambertMaterial(), WORN), petal: new THREE.MeshLambertMaterial(),
        };
    }, []);
    useThrowaway(...Object.values(shapes));
    useThrowaway(...Object.values(skins));
    const grass = useMemo(() => meadow(many ? 20000 : 6000), [many]);
    const { brown, grey } = useMemo(() => ({ brown: lists.pines.map((p) => ({ ...p, colour: '#5a4331' })), grey: lists.bloom.map((p) => ({ ...p, colour: '#6b5645' })) }), [lists]);
    return (
        <>
            <Many geometry={shapes.pine} material={skins.needles} spots={lists.pines} />
            <Many geometry={shapes.trunk} material={skins.bark} spots={brown} />
            <Many geometry={shapes.far} material={skins.needles} spots={lists.slope} shadow={false} />
            <Many geometry={shapes.bush} material={skins.leaves} spots={lists.bushes} shadow={false} />
            <Many geometry={shapes.bush} material={skins.leaves} spots={lists.tea} />
            <Many geometry={shapes.crown} material={skins.leaves} spots={lists.bloom} />
            <Many geometry={shapes.stem} material={skins.bark} spots={grey} />
            <Many geometry={shapes.rock} material={skins.stone} spots={lists.stones} />
            <Many geometry={shapes.block} material={skins.stone} spots={lists.blocks} />
            <Many geometry={shapes.petal} material={skins.petal} spots={lists.flowers} shadow={false} />
            <Many geometry={shapes.grass} material={skins.grass} spots={grass} shadow={false} share={lush} />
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
    // Standing seams, as on a real tin roof
    const slope = Math.atan2(h, w / 2), long = Math.hypot(h, w / 2), seams = Math.round(d / 0.55);
    return (
        <group position={at} rotation={turn}>
            <mesh geometry={geometry} userData={STILL}><meshLambertMaterial color={colour} /></mesh>
            {[1, -1].map((side) => Array.from({ length: seams + 1 }, (_, i) => (
                <Box key={`${side}${i}`} size={[long + 0.1, 0.07, 0.06]} at={[(side * w) / 4, h / 2 + 0.02, -d / 2 + 0.03 + (i * (d - 0.06)) / seams]} turn={[0, 0, -side * slope]} colour={colour} />
            )))}
            <Box size={[0.34, 0.12, d + 0.06]} at={[0, h + 0.02, 0]} colour="#5f2217" />
        </group>
    );
};

/* The homestay: cream walls, maroon roof, three floors of balconies, lit windows at night */
export const House = ({ env }) => {
    const panes = useRef([]), lamp = useRef();
    useFrame(() => {
        const n = env.current.night;
        panes.current.forEach((m) => { m.emissiveIntensity = n * 1.9; });
        lamp.current.intensity = n * 70;
    });
    let count = 0;
    const pane = (x, y, z, w = 1.1, h = 1.3, side = false) => {
        const i = count++;
        return (
            <group key={i} position={[x, y, z]} rotation={[0, side ? Math.PI / 2 : 0, 0]}>
                <Box size={[w + 0.24, h + 0.24, 0.1]} at={[0, 0, 0]} colour="#7a4a2c" />
                <mesh position={[0, 0, side && x < 0 ? -0.06 : 0.06]}>
                    <boxGeometry args={[w, h, 0.04]} />
                    <meshStandardMaterial ref={(m) => { if (m) panes.current[i] = m; }} color="#1b2a2e" emissive="#ffb45c" roughness={0.07} envMapIntensity={1.4} />
                </mesh>
                <Box size={[0.07, h, 0.16]} at={[0, 0, 0]} colour="#7a4a2c" />
            </group>
        );
    };
    return (
        <group position={[0, heightAt(0, 0), 0]}><Baked>
            <Box size={[12, 0.7, 9]} at={[0, 0.1, 0]} colour="#8d8377" />
            {[1.9, 4.75, 7.6].map((y) => <Box key={y} size={[10.6, 2.85, 7.2]} at={[0, y, 0]} colour="#e9d9b8" />)}
            {[3.3, 6.15].map((y) => <Box key={y} size={[10.9, 0.24, 7.5]} at={[0, y, 0]} colour="#8a4a35" />)}
            <Roof w={9.8} h={2.2} d={12.6} at={[0, 8.95, 0]} turn={[0, Math.PI / 2, 0]} colour="#6a2a20" />
            <Box size={[3.8, 2.85, 1]} at={[-2.9, 7.6, 3.9]} colour="#e9d9b8" />
            <Roof w={5.2} h={1.75} d={5} at={[-2.9, 8.95, 2.6]} colour="#732f24" />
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
const Sign = ({ spot }) => {
    const [map, setMap] = useState(null);
    useEffect(() => {
        let live = true, made;
        Promise.resolve(document.fonts?.load('600 104px "Cormorant Garamond"')).catch(() => {}).then(() => { if (live) { made = signTexture(spot.sign); setMap(made); } });
        return () => { live = false; made?.dispose(); };
    }, [spot]);
    return (
        <Spot {...spot.post}>
            {[-1.1, 1.1].map((px) => <Box key={px} size={[0.14, 2.9, 0.14]} at={[px, 1.05, 0]} colour="#6b4329" />)}
            <Box size={[2.9, 1.06, 0.1]} at={[0, 2, 0]} colour="#6b4329" />
            {map && [0, Math.PI].map((turn) => <mesh key={turn} position={[0, 2, turn ? -0.056 : 0.056]} rotation={[0, turn, 0]}><planeGeometry args={[2.76, 0.95]} /><meshLambertMaterial map={map} emissive="#fff" emissiveMap={map} emissiveIntensity={0.12} /></mesh>)}
        </Spot>
    );
};

const Ring = ({ spot, sim }) => {
    const ref = useRef();
    const geometry = useMemo(() => {
        const g = new THREE.RingGeometry(spot.radius - 0.16, spot.radius, 64, 1).rotateX(-Math.PI / 2);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, heightAt(spot.x + p.getX(i), spot.z + p.getZ(i)) + 0.13);
        return g;
    }, [spot]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    useFrame(({ clock }, dt) => {
        const s = sim.current, here = s.place === spot.id;
        const wanted = !s.driving ? 0 : here ? 0.7 : 0.26 + Math.sin(clock.elapsedTime * 2.4) * 0.1;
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

const FIRE = `varying vec2 u; uniform float time; uniform sampler2D grain; void main(){
    float n = texture2D(grain, vec2(u.x * 0.25, u.y * 0.22 - time * 0.55)).r * 0.65 + texture2D(grain, vec2(u.x * 0.6 + 0.3, u.y * 0.4 - time * 0.9)).r * 0.35;
    float x = (u.x - 0.5) * 2.0 + (n - 0.5) * 1.1 * u.y, shape = 1.0 - abs(x) / (0.78 * (1.0 - u.y) + 0.04), heat = shape * 1.1 + n * 0.9 - u.y * 1.15;
    float a = smoothstep(0.25, 0.6, heat) * smoothstep(0.0, 0.08, u.y) * step(0.0, shape);
    gl_FragColor = vec4(mix(vec3(0.95, 0.2, 0.02), vec3(1.0, 0.86, 0.42), smoothstep(0.45, 1.15, heat)), a); }`;
const Bonfire = ({ env }) => {
    const flame = useRef(), light = useRef();
    const at = useMemo(() => new THREE.Vector3(), []);
    const uniforms = useMemo(() => ({ time: shared.time, grain: shared.grain }), []);
    useFrame(({ clock, camera }) => {
        const t = clock.elapsedTime, n = env.current.night;
        // The flame stays upright and turns to the camera
        flame.current.getWorldPosition(at);
        flame.current.rotation.y = Math.atan2(camera.position.x - at.x, camera.position.z - at.z) - Math.atan2(flame.current.parent.matrixWorld.elements[8], flame.current.parent.matrixWorld.elements[10]);
        light.current.intensity = n * (46 + Math.sin(t * 11) * 7 + Math.sin(t * 17.3) * 6);
    });
    return (
        <>
            {[0, 1, 2, 3].map((i) => <mesh key={i} userData={STILL} rotation={[0, i * 0.8, Math.PI / 2 - 0.3]} position={[0, 0.25, 0]}><cylinderGeometry args={[0.09, 0.12, 1.4, 9]} /><meshLambertMaterial color={i % 2 ? '#3b281b' : '#5d3f29'} /></mesh>)}
            {Array.from({ length: 11 }, (_, i) => <mesh key={i} userData={STILL} position={[Math.cos(i * 0.571) * 0.95, 0.1, Math.sin(i * 0.571) * 0.95]} rotation={[i, i * 2, 0]}><dodecahedronGeometry args={[0.2 + (i % 3) * 0.03]} /><meshLambertMaterial color="#6d675f" /></mesh>)}
            {[0.6, 2.2, 3.8, 5.4].map((a) => <mesh key={a} userData={STILL} position={[Math.cos(a) * 2.1, 0.22, Math.sin(a) * 2.1]}><cylinderGeometry args={[0.34, 0.38, 0.46, 14]} /><meshLambertMaterial color="#8a6343" /></mesh>)}
            <mesh ref={flame} position={[0, 1, 0]} renderOrder={3}><planeGeometry args={[1.3, 1.8]} /><shaderMaterial transparent depthWrite={false} side={THREE.DoubleSide} uniforms={uniforms} vertexShader="varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }" fragmentShader={FIRE} /></mesh>
            <pointLight ref={light} position={[0, 1.2, 0]} color="#ff8a3a" distance={16} decay={1.8} />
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
    return <instancedMesh ref={ref} args={[undefined, undefined, 30]} castShadow frustumCulled={false}><sphereGeometry args={[ORANGE, 14, 9]} /><meshStandardMaterial color="#e26f12" roughness={0.5} /></instancedMesh>;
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

/* Mist lying in the valley: soft sheets that always face the camera */
export const Mist = ({ many }) => {
    const ref = useRef();
    const [map] = useState(puffTexture);
    useEffect(() => () => map.dispose(), [map]);
    const count = many ? 30 : 16;
    const spots = useMemo(() => {
        const o = new THREE.Object3D(), list = new Float32Array(count * 16);
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2 + hash(i, 61) * 0.3, r = 100 + hash(i, 62) * 120;
            o.position.set(Math.cos(a) * r, -27 + hash(i, 63) * 13, Math.sin(a) * r);
            o.scale.set(85 + hash(i, 64) * 70, 15 + hash(i, 65) * 12, 1);
            o.updateMatrix();
            list.set(o.matrix.elements, i * 16);
        }
        return list;
    }, [count]);
    useLayoutEffect(() => { ref.current.instanceMatrix.array.set(spots); ref.current.instanceMatrix.needsUpdate = true; }, [spots]);
    const uniforms = useMemo(() => ({ map: { value: map }, tint: shared.air }), [map]);
    useFrame((_, dt) => { ref.current.rotation.y += Math.min(dt, 0.05) * 0.004; });
    return (
        <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false} renderOrder={2}>
            <planeGeometry />
            <shaderMaterial transparent depthWrite={false} uniforms={uniforms}
                vertexShader="varying vec2 u; varying float near; void main(){ u = uv; vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * vec2(instanceMatrix[0][0], instanceMatrix[1][1]); near = smoothstep(25.0, 80.0, -c.z); gl_Position = projectionMatrix * c; }"
                fragmentShader="varying vec2 u; varying float near; uniform sampler2D map; uniform vec3 tint; void main(){ gl_FragColor = vec4(tint, texture2D(map, u).a * 0.6 * near);
                #include <colorspace_fragment>
                }" />
        </instancedMesh>
    );
};
