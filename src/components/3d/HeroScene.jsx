import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/* Dawn over a Kanchenjunga-like massif. Everything is generated here, so nothing is fetched at runtime. */

const hash = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
};
const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
};
const ridged = (x, y, octaves) => {
    let sum = 0, amp = 0.5, freq = 1;
    for (let i = 0; i < octaves; i++) {
        const n = 1 - Math.abs(noise(x * freq, y * freq) * 2 - 1);
        sum += n * n * amp;
        amp *= 0.5;
        freq *= 2.07;
    }
    return sum;
};
const bump = (x, centre, width) => Math.exp(-(((x - centre) / width) ** 2));

const massifHeight = (x, z) => {
    const spine = Math.max(0, 1 - Math.abs(z) / 17);
    const peaks = 15 * bump(x, 15, 9) + 10.5 * bump(x, 31, 8) + 9.5 * bump(x, -3, 9) + 7 * bump(x, -24, 13) + 6.5 * bump(x, 50, 12) + 3;
    return peaks * spine ** 1.25 * (0.45 + ridged(x * 0.085 + 9, z * 0.085 + 4, 7) * 0.95);
};

const buildTerrain = (width, depth, sx, sz, heightAt, colourAt) => {
    const geometry = new THREE.PlaneGeometry(width, depth, sx, sz);
    geometry.rotateX(-Math.PI / 2);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
    geometry.computeVertexNormals();
    const normals = geometry.attributes.normal;
    const colours = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
        colourAt(c, pos.getX(i), pos.getY(i), pos.getZ(i), normals.getY(i));
        c.toArray(colours, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    return geometry;
};

const Massif = () => {
    const geometry = useMemo(() => {
        const rock = new THREE.Color('#3d4f5c'), snow = new THREE.Color('#fdf6ee');
        return buildTerrain(170, 36, 340, 100, massifHeight, (c, x, y, z, slope) => {
            const line = 3.6 + noise(x * 0.5, z * 0.5) * 2.4;
            const cover = THREE.MathUtils.smoothstep(y, line, line + 2.2) * THREE.MathUtils.smoothstep(slope, 0.2, 0.44);
            c.copy(rock).lerp(snow, cover);
        });
    }, []);
    useEffect(() => () => geometry.dispose(), [geometry]);
    return (
        <mesh geometry={geometry} position={[0, -2, -62]}>
            <meshStandardMaterial vertexColors roughness={0.95} />
        </mesh>
    );
};

const RIDGES = [
    { z: -40, y: -3.4, h: 4.6, seed: 3, colour: '#2f5a5c' },
    { z: -25, y: -4.4, h: 4.4, seed: 17, colour: '#1f4a43' },
    { z: -11, y: -5.3, h: 3.4, seed: 31, colour: '#143530' },
];
const ridgeHeight = (ridge, x, z) =>
    ridge.h * Math.max(0, 1 - (z / 8) ** 2) * (0.35 + ridged(x * 0.05 + ridge.seed, z * 0.06 + ridge.seed, 4) * 1.1);

const Ridge = ({ ridge }) => {
    const geometry = useMemo(() => {
        const base = new THREE.Color(ridge.colour);
        return buildTerrain(130, 16, 150, 22, (x, z) => ridgeHeight(ridge, x, z), (c, x, y, z) => {
            c.copy(base).multiplyScalar(0.75 + noise(x * 1.4, z * 1.4) * 0.5);
        });
    }, [ridge]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    return (
        <mesh geometry={geometry} position={[0, ridge.y, ridge.z]}>
            <meshStandardMaterial vertexColors roughness={1} />
        </mesh>
    );
};

// Three stacked skirts in one geometry, so each pine is still a single instance.
const pineGeometry = () => {
    const tiers = [[0.5, 0.5, -0.25], [0.38, 0.46, 0.06], [0.24, 0.42, 0.32]].map(([r, h, y]) =>
        new THREE.ConeGeometry(r, h, 8).translate(0, y, 0).toNonIndexed());
    const merged = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) {
        const parts = tiers.map((t) => t.attributes[name].array);
        const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
        parts.reduce((offset, p) => { all.set(p, offset); return offset + p.length; }, 0);
        merged.setAttribute(name, new THREE.BufferAttribute(all, 3));
    }
    tiers.forEach((t) => t.dispose());
    return merged;
};

const Pines = ({ count }) => {
    const ref = useRef();
    const geometry = useMemo(() => pineGeometry(), []);
    useEffect(() => () => geometry.dispose(), [geometry]);
    useLayoutEffect(() => {
        const o = new THREE.Object3D();
        for (let i = 0; i < count; i++) {
            const ridge = RIDGES[i % 3 === 0 ? 1 : 2];
            const spread = ridge === RIDGES[2] ? 44 : 84;
            const x = (hash(i, 1) - 0.5) * spread;
            const z = (hash(i, 2) - 0.5) * 9;
            const s = 0.4 + hash(i, 3) ** 2 * 0.75;
            o.position.set(x, ridge.y + ridgeHeight(ridge, x, z) + s * 0.62, ridge.z + z);
            o.scale.set(s * 0.62, s * 1.5, s * 0.62);
            o.rotation.y = hash(i, 4) * Math.PI;
            o.updateMatrix();
            ref.current.setMatrixAt(i, o.matrix);
        }
        ref.current.instanceMatrix.needsUpdate = true;
    }, [count]);
    return (
        <instancedMesh ref={ref} args={[geometry, undefined, count]} frustumCulled={false}>
            <meshStandardMaterial color="#0f2f29" roughness={1} />
        </instancedMesh>
    );
};

const Sky = () => {
    const uniforms = useMemo(() => ({
        top: { value: new THREE.Color('#16384a') },
        mid: { value: new THREE.Color('#6d93a0') },
        low: { value: new THREE.Color('#f3bd8a') },
        glow: { value: new THREE.Color('#ffd9a6') },
    }), []);
    return (
        <mesh position={[0, 14, -95]}>
            <planeGeometry args={[320, 120]} />
            <shaderMaterial depthWrite={false} uniforms={uniforms}
                vertexShader="varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }"
                fragmentShader={`
                    varying vec2 vUv; uniform vec3 top, mid, low, glow;
                    void main(){
                        vec3 c = mix(low, mid, smoothstep(0.38, 0.57, vUv.y));
                        c = mix(c, top, smoothstep(0.53, 0.78, vUv.y));
                        float d = distance(vec2(vUv.x * 2.67, vUv.y), vec2(1.52, 0.47));
                        c += glow * 0.5 * exp(-d * d * 22.0);
                        gl_FragColor = vec4(c, 1.0);
                        #include <colorspace_fragment>
                    }`}
            />
        </mesh>
    );
};

const Mist = ({ z, y, height, opacity, speed, seed }) => {
    const ref = useRef();
    const uniforms = useMemo(() => ({ t: { value: seed }, strength: { value: opacity } }), [seed, opacity]);
    useFrame((_, dt) => { ref.current.uniforms.t.value += Math.min(dt, 0.05) * speed; });
    return (
        <mesh position={[0, y, z]}>
            <planeGeometry args={[150, height]} />
            <shaderMaterial ref={ref} transparent depthWrite={false} uniforms={uniforms}
                vertexShader="varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }"
                fragmentShader={`
                    varying vec2 vUv; uniform float t, strength;
                    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
                    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
                        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
                    void main(){
                        vec2 p = vec2(vUv.x * 9.0 + t, vUv.y * 2.4);
                        float v = n(p) * 0.55 + n(p * 2.3 + t * 0.4) * 0.3 + n(p * 4.7) * 0.15;
                        float edge = smoothstep(0.0, 0.4, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
                        gl_FragColor = vec4(vec3(0.97, 0.9, 0.84), smoothstep(0.22, 0.8, v) * edge * strength);
                        #include <colorspace_fragment>
                    }`}
            />
        </mesh>
    );
};

const Snow = ({ count }) => {
    const ref = useRef();
    const positions = useMemo(() => {
        const p = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            p[i * 3] = (hash(i, 7) - 0.5) * 44;
            p[i * 3 + 1] = hash(i, 8) * 20 - 5;
            p[i * 3 + 2] = -hash(i, 9) * 24 + 8;
        }
        return p;
    }, [count]);
    useFrame(({ clock }, dt) => {
        const a = ref.current.geometry.attributes.position;
        const step = Math.min(dt, 0.05);
        for (let i = 0; i < count; i++) {
            let y = a.getY(i) - step * (0.25 + hash(i, 5) * 0.35);
            if (y < -5) y = 15;
            a.setY(i, y);
            a.setX(i, a.getX(i) + Math.sin(clock.elapsedTime * 0.4 + i) * step * 0.16);
        }
        a.needsUpdate = true;
    });
    return (
        <points ref={ref} frustumCulled={false}>
            <bufferGeometry>
                <bufferAttribute attach="attributes-position" args={[positions, 3]} />
            </bufferGeometry>
            <pointsMaterial color="#fff6ea" size={0.07} transparent opacity={0.75} depthWrite={false} />
        </points>
    );
};

/* Pointer moves the viewpoint slightly; scrolling climbs out of the valley. */
const CameraRig = ({ narrow }) => {
    const pointer = useRef({ x: 0, y: 0 });
    useEffect(() => {
        const move = (e) => {
            pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
            pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
        };
        window.addEventListener('pointermove', move, { passive: true });
        return () => window.removeEventListener('pointermove', move);
    }, []);
    useFrame(({ camera }, dt) => {
        const scroll = Math.min(1, window.scrollY / window.innerHeight);
        const k = 1 - Math.exp(-dt * 2.5);
        const lookX = narrow ? 13 : 3;
        camera.position.x += (pointer.current.x * 2.2 + (narrow ? 6 : 0) - camera.position.x) * k;
        camera.position.y += (3.2 - pointer.current.y * 0.7 + scroll * 5 - camera.position.y) * k;
        camera.position.z += (15 - scroll * 7 - camera.position.z) * k;
        camera.lookAt(lookX + pointer.current.x * 0.6, narrow ? 1.5 : 4.2, -50);
    });
    return null;
};

const HeroScene = ({ onReady }) => {
    const wrap = useRef(null);
    const [visible, setVisible] = useState(true);
    const narrow = window.innerWidth < 768;

    useEffect(() => {
        const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
        observer.observe(wrap.current);
        return () => observer.disconnect();
    }, []);

    return (
        <div ref={wrap} className="hero-canvas">
            <Canvas
                dpr={[1, narrow ? 1.25 : 1.6]}
                frameloop={visible ? 'always' : 'never'}
                camera={{ position: [narrow ? 6 : 0, 3.2, 17], fov: narrow ? 52 : 38, near: 0.1, far: 220 }}
                gl={{ antialias: true, powerPreference: 'high-performance' }}
                onCreated={() => onReady?.()}
            >
                <fog attach="fog" args={['#a9b3ae', 26, 135]} />
                <hemisphereLight args={['#a8c8dc', '#24413a', 1.15]} />
                <directionalLight position={[46, 24, 26]} intensity={3.9} color="#ffbf85" />
                <Sky />
                <Massif />
                <Mist z={-46} y={0.6} height={9} opacity={0.85} speed={0.05} seed={2} />
                <Ridge ridge={RIDGES[0]} />
                <Mist z={-31} y={-1.2} height={7} opacity={0.7} speed={0.08} seed={11} />
                <Ridge ridge={RIDGES[1]} />
                <Mist z={-17} y={-2.8} height={5} opacity={0.5} speed={0.12} seed={23} />
                <Ridge ridge={RIDGES[2]} />
                <Pines count={narrow ? 320 : 800} />
                <Snow count={narrow ? 120 : 320} />
                <CameraRig narrow={narrow} />
            </Canvas>
        </div>
    );
};

export default HeroScene;
