import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei/core/PerformanceMonitor';
import * as THREE from 'three';
import { gsap } from 'gsap';
import Jeep from './Jeep';
import { Clouds, Hill, House, Landmarks, Plants } from './Scenery';
import { hash } from './land';
import { createSim, stepSim } from './sim';

const DAY = { top: '#2f7fa8', low: '#fbd3a4', fog: '#dcc9b4', sun: '#ffd3a0', sky: '#cfe6f2', ground: '#7c8a5a', sea: '#f0e4d8' };
const NIGHT = { top: '#050d24', low: '#2b3c68', fog: '#1d2a4a', sun: '#8fb0ff', sky: '#33477c', ground: '#131c2c', sea: '#2c3b5f' };

/* Blends every light and the sky between golden hour and night */
const Atmosphere = ({ env, sim, shadows }) => {
    const sun = useRef(), fill = useRef(), sky = useRef(), stars = useRef(), disc = useRef(), aim = useRef(), sea = useRef();
    const mix = useMemo(() => Object.fromEntries(Object.keys(DAY).map((k) => [k, { a: new THREE.Color(DAY[k]), b: new THREE.Color(NIGHT[k]), out: new THREE.Color(DAY[k]) }])), []);
    const uniforms = useMemo(() => ({ top: { value: new THREE.Color(DAY.top) }, low: { value: new THREE.Color(DAY.low) } }), []);
    const points = useMemo(() => {
        const p = new Float32Array(700 * 3);
        for (let i = 0; i < 700; i++) {
            const a = hash(i, 1) * Math.PI * 2, h = 0.08 + hash(i, 2) * 0.9, r = Math.sqrt(1 - h * h);
            p.set([Math.cos(a) * r * 330, h * 330, Math.sin(a) * r * 330], i * 3);
        }
        return p;
    }, []);
    useEffect(() => { sun.current.target = aim.current; }, []);
    useFrame(({ scene }) => {
        const n = env.current.night;
        Object.values(mix).forEach((c) => c.out.copy(c.a).lerp(c.b, n));
        sun.current.color.copy(mix.sun.out);
        sun.current.intensity = 3.7 - n * 2.5;
        fill.current.color.copy(mix.sky.out);
        fill.current.groundColor.copy(mix.ground.out);
        fill.current.intensity = 1.5 + n * 0.5;
        sky.current.uniforms.top.value.copy(mix.top.out);
        sky.current.uniforms.low.value.copy(mix.low.out);
        scene.fog.color.copy(mix.fog.out);
        sea.current.color.copy(mix.sea.out);
        stars.current.opacity = n;
        disc.current.position.set(95, 66 + n * 22, -285);
        disc.current.scale.setScalar(13 - n * 5);
        disc.current.material.color.set(n > 0.5 ? '#eef3ff' : '#fff0cf');
        // The shadow area travels with the jeep, or covers the house while nobody drives
        const s = sim.current, k = s.driving ? 1 : 0;
        aim.current.position.set(s.x * k, 0, s.z * k);
        sun.current.position.set(s.x * k + 34, 36, s.z * k + 24);
    });
    return (
        <>
            <fog attach="fog" args={[DAY.fog, 70, 330]} />
            <hemisphereLight ref={fill} />
            <directionalLight ref={sun} castShadow={shadows > 0} shadow-mapSize={[shadows || 512, shadows || 512]} shadow-bias={-0.0006} shadow-normalBias={0.06}
                shadow-camera-left={-38} shadow-camera-right={38} shadow-camera-top={38} shadow-camera-bottom={-38} shadow-camera-near={1} shadow-camera-far={130} />
            <object3D ref={aim} />
            <mesh renderOrder={-2}>
                <sphereGeometry args={[350, 32, 20]} />
                <shaderMaterial ref={sky} side={THREE.BackSide} depthWrite={false} uniforms={uniforms}
                    vertexShader="varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }"
                    fragmentShader={`varying vec3 p; uniform vec3 top, low;
                        void main(){ gl_FragColor = vec4(mix(low, top, pow(smoothstep(-0.02, 0.5, p.y), 0.75)), 1.0);
                        #include <colorspace_fragment>
                        }`} />
            </mesh>
            {/* The sea of cloud below the hill */}
            <mesh position={[0, -13.5, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[345, 48]} /><meshBasicMaterial ref={sea} fog={false} /></mesh>
            <points renderOrder={-1}>
                <bufferGeometry><bufferAttribute attach="attributes-position" args={[points, 3]} /></bufferGeometry>
                <pointsMaterial ref={stars} color="#fff" size={1.7} transparent opacity={0} depthWrite={false} fog={false} />
            </points>
            <mesh ref={disc} renderOrder={-1}><sphereGeometry args={[1, 24, 16]} /><meshBasicMaterial fog={false} toneMapped={false} /></mesh>
        </>
    );
};

const wide = new THREE.Vector3(), wideLook = new THREE.Vector3(), near = new THREE.Vector3(), nearLook = new THREE.Vector3(), look = new THREE.Vector3();

/* Steps the jeep, then places the camera between the postcard view and the driving view */
const Director = ({ sim, env, narrow }) => {
    const pointer = useRef({ x: 0, y: 0 });
    const chase = useRef(new THREE.Vector3());
    useEffect(() => {
        const move = (e) => { pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1; pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1; };
        window.addEventListener('pointermove', move, { passive: true });
        return () => window.removeEventListener('pointermove', move);
    }, []);
    useFrame(({ camera, clock }, raw) => {
        const dt = Math.min(raw, 0.05), s = sim.current, e = env.current, t = clock.elapsedTime;
        stepSim(s, dt);
        const k = 1 - Math.exp(-dt * 4);
        chase.current.lerp(near.set(s.x, s.y, s.z), e.drive < 0.02 ? 1 : k);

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

        near.copy(chase.current); nearLook.copy(chase.current);
        const back = narrow ? 24 : 18;
        near.x += Math.sin(s.heading) * -2; near.y += narrow ? 11 : 8; near.z += back;
        // Rise over the roof when driving behind the house
        near.y += 9 * THREE.MathUtils.smoothstep(12 - Math.abs(near.x), 0, 5) * THREE.MathUtils.smoothstep(near.z, -13, -8) * (1 - THREE.MathUtils.smoothstep(near.z, 6, 11));
        nearLook.y += narrow ? 2.6 : 3.3; nearLook.z -= 6;

        camera.position.lerpVectors(wide, near, e.drive);
        camera.position.y += Math.sin(e.drive * Math.PI) * 6;
        camera.lookAt(look.lerpVectors(wideLook, nearLook, e.drive));
    });
    return null;
};

/* Tells the page about a new place, without re-rendering every frame */
const Watch = ({ sim, onPlace }) => {
    const last = useRef(null);
    useFrame(() => {
        const now = sim.current.driving ? sim.current.place : null;
        if (now !== last.current) { last.current = now; onPlace(now); }
    });
    return null;
};

const HillWorld = ({ sim, env, active, onReady, onPlace }) => {
    const narrow = window.innerWidth < 768;
    const top = Math.min(window.devicePixelRatio || 1, narrow ? 1.5 : 1.3);
    const [quality, setQuality] = useState(2); // 2 full, 1 softer, 0 softest, without shadows
    useLayoutEffect(() => { Object.assign(sim.current, createSim()); }, [sim]);
    useEffect(() => { gsap.to(env.current, { intro: 0, duration: 3.2, ease: 'power3.out', delay: 0.1 }); }, [env]);
    return (
        <Canvas
            shadows="percentage"
            dpr={[top, Math.min(top, 1), Math.min(top, 0.8)][2 - quality]}
            frameloop={active ? 'always' : 'never'}
            camera={{ position: [0, 80, 140], fov: narrow ? 46 : 38, near: 0.5, far: 520 }}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
            onCreated={() => onReady()}
        >
            <PerformanceMonitor bounds={() => [27, 200]} ms={200} iterations={6} onDecline={() => setQuality((q) => Math.max(0, q - 1))} />
            <Atmosphere env={env} sim={sim} shadows={quality === 0 ? 0 : narrow ? 1024 : 2048} />
            <Director sim={sim} env={env} narrow={narrow} />
            <Hill detail={narrow ? 120 : 160} />
            <Plants many={!narrow} sim={sim} />
            <House env={env} />
            <Landmarks env={env} sim={sim} />
            <Clouds many={!narrow} />
            <Jeep sim={sim} env={env} />
            <Watch sim={sim} onPlace={onPlace} />
        </Canvas>
    );
};

export default HillWorld;
