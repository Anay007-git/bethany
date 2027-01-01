import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei/core/PerformanceMonitor';
import * as THREE from 'three';
import { gsap } from 'gsap';
import Jeep from './Jeep';
import { House, Land, Landmarks, Mist, Plants } from './Scenery';
import { Animals } from './Animals';
import { hash, heightAt } from './land';
import { plant, solidPlants } from './plants';
import { prepare, shared, tick } from './textures';
import { createSim, stepSim } from './sim';

const DAY = { top: '#3f78b0', low: '#c3d2dc', sun: '#ffe0b4', sky: '#bcd6ee', ground: '#6f6a48', mist: '#eef1f2' };
const NIGHT = { top: '#040a1b', low: '#1b2844', sun: '#9db8ee', sky: '#3d5486', ground: '#10151f', mist: '#33425f' };
const SUN = new THREE.Vector3(0.72, 0.56, 0.42).normalize(); // over the eastern ridge, a little after breakfast

const SKY = `varying vec3 p; uniform vec3 top, low, tint, sun; uniform float night, time; uniform sampler2D grain;
    void main(){
        vec3 d = normalize(p); float h = max(d.y, 0.0);
        vec3 c = mix(low, top, 1.0 - exp(-h * 3.6));
        float s = max(dot(d, sun), 0.0);
        c += tint * (pow(s, 8.0) * 0.1 + pow(s, 90.0) * 0.28) * (1.0 - night * 0.75);
        // High thin cloud, drifting
        vec2 q = d.xz / (h + 0.16) * 0.055 + time * 0.00035;
        float n = texture2D(grain, q).r * 0.6 + texture2D(grain, q * 2.7 + 0.3).r * 0.28 + texture2D(grain, q * 6.1).r * 0.12;
        float cloud = smoothstep(0.47, 0.72, n) * smoothstep(0.03, 0.26, h) * 0.8;
        c = mix(c, mix(vec3(0.95, 0.96, 0.97), vec3(0.09, 0.12, 0.2), night) * (0.82 + n * 0.3), cloud);
        c = mix(c, mix(vec3(1.0, 0.97, 0.88), vec3(0.92, 0.95, 1.0), night), smoothstep(0.99925, 0.9996, s));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
    }`;
const SKY_VERTEX = 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

/* What glass, paint and tin reflect: this sky, above dull green ground */
const useReflections = () => {
    const gl = useThree((t) => t.gl), scene = useThree((t) => t.scene);
    useEffect(() => {
        const world = new THREE.Scene(), ball = new THREE.SphereGeometry(10, 32, 24);
        const skin = new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
            uniforms: { sun: { value: SUN } },
            fragmentShader: 'varying vec3 p; uniform vec3 sun; void main(){ vec3 d = normalize(p); vec3 c = d.y > 0.0 ? mix(vec3(0.72, 0.8, 0.86), vec3(0.16, 0.34, 0.66), 1.0 - exp(-d.y * 3.0)) : vec3(0.12, 0.13, 0.07); c += vec3(9.0, 7.5, 5.0) * pow(max(dot(d, sun), 0.0), 260.0); gl_FragColor = vec4(c, 1.0); }' });
        world.add(new THREE.Mesh(ball, skin));
        const maker = new THREE.PMREMGenerator(gl), made = maker.fromScene(world, 0.02);
        scene.environment = made.texture; // eslint-disable-line react-hooks/immutability
        return () => { scene.environment = null; made.dispose(); maker.dispose(); ball.dispose(); skin.dispose(); };
    }, [gl, scene]);
};

/* Blends every light and the sky between morning and night */
const Atmosphere = ({ env, sim, shadows }) => {
    const sun = useRef(), fill = useRef(), sky = useRef(), stars = useRef(), aim = useRef();
    const mix = useMemo(() => Object.fromEntries(Object.keys(DAY).map((k) => [k, { a: new THREE.Color(DAY[k]), b: new THREE.Color(NIGHT[k]), out: new THREE.Color(DAY[k]) }])), []);
    const uniforms = useMemo(() => ({ top: { value: mix.top.out }, low: { value: mix.low.out }, tint: { value: mix.sun.out }, sun: { value: SUN }, night: { value: 0 }, time: shared.time, grain: shared.grain }), [mix]);
    const points = useMemo(() => {
        const p = new Float32Array(900 * 3);
        for (let i = 0; i < 900; i++) {
            const a = hash(i, 1) * Math.PI * 2, h = 0.08 + hash(i, 2) * 0.9, r = Math.sqrt(1 - h * h);
            p.set([Math.cos(a) * r * 850, h * 850, Math.sin(a) * r * 850], i * 3);
        }
        return p;
    }, []);
    useReflections();
    useEffect(() => { sun.current.target = aim.current; }, []);
    useFrame(({ scene, clock }) => {
        const n = env.current.night;
        tick(clock.elapsedTime);
        Object.values(mix).forEach((c) => c.out.copy(c.a).lerp(c.b, n));
        sun.current.color.copy(mix.sun.out);
        sun.current.intensity = 4.2 - n * 2.5;
        fill.current.color.copy(mix.sky.out);
        fill.current.groundColor.copy(mix.ground.out);
        fill.current.intensity = 1.5 + n * 0.35;
        scene.environmentIntensity = 0.55 - n * 0.47;
        sky.current.uniforms.night.value = n;
        scene.fog.color.copy(mix.low.out);
        shared.haze.value.copy(mix.low.out);
        shared.air.value.copy(mix.mist.out);
        stars.current.opacity = n * 0.9;
        // The shadow area travels with the jeep, or covers the house while nobody drives
        const s = sim.current, k = s.driving ? 1 : 0;
        aim.current.position.set(s.x * k, 0, s.z * k);
        sun.current.position.copy(SUN).multiplyScalar(70).add(aim.current.position);
    });
    return (
        <>
            <fogExp2 attach="fog" args={[DAY.low, 0.0032]} />
            <hemisphereLight ref={fill} />
            <directionalLight ref={sun} castShadow={shadows > 0} shadow-mapSize={[shadows || 512, shadows || 512]} shadow-bias={-0.0006} shadow-normalBias={0.05}
                shadow-camera-left={-36} shadow-camera-right={36} shadow-camera-top={36} shadow-camera-bottom={-36} shadow-camera-near={1} shadow-camera-far={140} />
            <object3D ref={aim} />
            <mesh renderOrder={-2} frustumCulled={false}>
                <sphereGeometry args={[900, 32, 20]} />
                <shaderMaterial ref={sky} side={THREE.BackSide} depthWrite={false} uniforms={uniforms} vertexShader={SKY_VERTEX} fragmentShader={SKY} />
            </mesh>
            <points renderOrder={-1} frustumCulled={false}>
                <bufferGeometry><bufferAttribute attach="attributes-position" args={[points, 3]} /></bufferGeometry>
                <pointsMaterial ref={stars} color="#fff" size={1.6} sizeAttenuation={false} transparent opacity={0} depthWrite={false} fog={false} />
            </points>
        </>
    );
};

const wide = new THREE.Vector3(), wideLook = new THREE.Vector3(), near = new THREE.Vector3(), nearLook = new THREE.Vector3(), look = new THREE.Vector3();

/* Steps the jeep, then places the camera between the postcard view and the driving view */
const Director = ({ sim, env, narrow, calm }) => {
    const pointer = useRef({ x: 0, y: 0 });
    const chase = useRef({ heading: 0, x: 0, y: 0, z: 0, back: 7, shake: 0 });
    useEffect(() => {
        const move = (e) => { pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1; pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1; };
        window.addEventListener('pointermove', move, { passive: true });
        return () => window.removeEventListener('pointermove', move);
    }, []);
    useFrame(({ camera, clock }, raw) => {
        const dt = Math.min(raw, 0.05), s = sim.current, e = env.current, t = clock.elapsedTime;
        stepSim(s, dt);
        // Follow from behind, swinging round a moment after the jeep does
        const c = chase.current, ease = (rate) => (e.drive < 0.02 ? 1 : 1 - Math.exp(-dt * rate));
        c.x += (s.x - c.x) * ease(14); c.z += (s.z - c.z) * ease(14); c.y += (s.y - c.y) * ease(7);
        c.heading += Math.atan2(Math.sin(s.heading - c.heading), Math.cos(s.heading - c.heading)) * ease(3.6);
        const fx = Math.sin(c.heading), fz = Math.cos(c.heading), v = Math.abs(s.speed);
        // Never inside the house: close up until there is a clear view
        let room = (narrow ? 8.6 : 7) + v * 0.09;
        while (room > 3 && Math.abs(c.x - fx * room) < 6.6 && Math.abs(c.z - fz * room) < 6.6) room -= 0.25;
        c.back += (room - c.back) * ease(room < c.back ? 10 : 2.5);
        c.shake = calm ? 0 : s.hit * 0.16 + v * (0.0006 + s.rough * 0.0022);

        const sway = Math.sin(t * 0.12) * 5 + pointer.current.x * 4, scroll = e.scroll;
        if (narrow) {
            wide.set(sway * 0.7, 25 - scroll * 9, 104 - scroll * 46);
            wideLook.set(0, 15 - scroll * 9, 0);
        } else {
            wide.set(-7 + sway + scroll * 7, 17 - pointer.current.y * 1.5 - scroll * 3, 68 - scroll * 34);
            wideLook.set(-13 + scroll * 13, 8.5 - scroll * 3, 0);
        }
        // Opening shot: down through the clouds
        wide.y += e.intro * 62; wide.z += e.intro * 70; wideLook.y += e.intro * 14;

        near.set(c.x - fx * c.back, c.y + (narrow ? 3.4 : 2.7), c.z - fz * c.back);
        near.y = Math.max(near.y, heightAt(near.x, near.z) + 1.5);
        near.x += Math.sin(t * 47) * c.shake; near.y += Math.sin(t * 53 + 1) * c.shake;
        nearLook.set(c.x + fx * 5, c.y + 1.5, c.z + fz * 5);

        camera.position.lerpVectors(wide, near, e.drive);
        camera.position.y += Math.sin(e.drive * Math.PI) * 6;
        camera.lookAt(look.lerpVectors(wideLook, nearLook, e.drive));
        const fov = (narrow ? 46 : 38) + e.drive * ((narrow ? 14 : 15) + (calm ? 0 : v * 0.5));
        if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    });
    return null;
};

/* Tells the page about a new place or wild animal, without re-rendering every frame */
const Watch = ({ sim, onPlace, onSpot }) => {
    const lastPlace = useRef(null), lastAnimal = useRef('');
    useFrame(() => {
        const s = sim.current;
        const now = s.driving ? s.place : null;
        if (now !== lastPlace.current) { lastPlace.current = now; onPlace(now); }
        const ids = s.driving ? (s.wildlifeAll || []) : [];
        const sig = ids.join(',');
        if (sig !== lastAnimal.current) {
            lastAnimal.current = sig;
            if (ids.length) onSpot?.(ids);
        }
    });
    return null;
};

/* Says "ready" only once a frame has really been drawn, and reports a graphics card that gives up */
const Health = ({ onReady, onFail }) => {
    const gl = useThree((t) => t.gl), frames = useRef(0);
    useEffect(() => {
        const canvas = gl.domElement, lost = () => onFail('graphics memory');
        canvas.addEventListener('webglcontextlost', lost);
        gl.debug.onShaderError = (context, program, vertex, fragment) => { // eslint-disable-line react-hooks/immutability
            const log = [vertex, fragment].map((s) => context.getShaderInfoLog(s)).join(' ').trim();
            console.error('3D shader', log);
            onFail(`shader: ${log}`);
        };
        return () => canvas.removeEventListener('webglcontextlost', lost);
    }, [gl, onFail]);
    useFrame(() => { frames.current += 1; if (frames.current === 3) onReady(); });
    return null;
};

const HillWorld = ({ sim, env, active, light, calm, onReady, onFail, onPlace, onSpot, spottedRef }) => {
    const narrow = window.innerWidth < 768;
    // A phone held sideways is wide, but still a phone
    const small = light || narrow || (window.matchMedia('(pointer: coarse)').matches && Math.min(window.innerWidth, window.innerHeight) < 600);
    const top = light ? 1 : Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.3);
    const started = useRef(false);
    // If the browser refuses to open the scene at all, nothing throws, so watch the clock
    useEffect(() => {
        if (!active) return undefined; // nothing is drawn while scrolled away
        const timer = setTimeout(() => { if (!started.current) onFail('no picture after 25 seconds'); }, 25000);
        return () => clearTimeout(timer);
    }, [onFail, active]);
    const ready = useCallback(() => { started.current = true; onReady(); }, [onReady]);
    const [quality, setQuality] = useState(light ? 0 : 2); // 2 full, 1 softer, 0 softest, without shadows
    const [lists] = useState(() => { prepare(); return plant(!small); });
    useLayoutEffect(() => { Object.assign(sim.current, createSim(solidPlants(lists))); }, [sim, lists]);
    useEffect(() => { gsap.to(env.current, { intro: 0, duration: calm ? 0 : 3.2, ease: 'power3.out', delay: calm ? 0 : 0.1 }); }, [env, calm]);
    return (
        <Canvas
            shadows="percentage"
            dpr={[top, Math.min(top, 1), Math.min(top, 0.8)][2 - quality]}
            frameloop={active ? 'always' : 'never'}
            camera={{ position: [0, 80, 140], fov: narrow ? 46 : 38, near: 0.3, far: 1100 }}
            gl={(given) => {
                try {
                    return new THREE.WebGLRenderer({ ...given, antialias: !light, powerPreference: 'high-performance' });
                } catch (e) {
                    onFail(e.message);
                    throw e;
                }
            }}
        >
            <Health onReady={ready} onFail={onFail} />
            <PerformanceMonitor bounds={() => [22, 200]} ms={200} iterations={6} onDecline={() => setQuality((q) => Math.max(0, q - 1))} />
            <Atmosphere env={env} sim={sim} shadows={quality === 0 ? 0 : small ? 1024 : 2048} />
            <Director sim={sim} env={env} narrow={narrow} calm={calm} />
            <Land detail={light ? 80 : small ? 110 : 150} />
            <Plants many={!small} lists={lists} lush={[0.35, 0.65, 1][quality]} />
            <House env={env} />
            <Landmarks env={env} sim={sim} />
            <Animals sim={sim} spottedRef={spottedRef} />
            <Mist many={!small} />
            <Jeep sim={sim} env={env} />
            <Watch sim={sim} onPlace={onPlace} onSpot={onSpot} />
        </Canvas>
    );
};

export default HillWorld;
