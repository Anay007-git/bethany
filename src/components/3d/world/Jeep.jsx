import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { heightAt } from './land';
import { puffTexture } from './textures';
import Baked from './Baked';

const STILL = { still: true };
const PAINT = '#1d5a50', CREAM = '#e6dec9', BLACK = '#1b1c1c', STEEL = '#a9adb0';
const Part = ({ geometry, at, turn, colour }) => {
    useEffect(() => () => geometry.dispose(), [geometry]);
    return <mesh geometry={geometry} position={at} rotation={turn} userData={STILL}><meshBasicMaterial color={colour} /></mesh>;
};
const Block = ({ size, at, colour, turn, round = 0.04 }) => {
    const [w, h, d] = size;
    const geometry = useMemo(() => new RoundedBoxGeometry(w, h, d, 1, Math.min(round, w / 2.01, h / 2.01, d / 2.01)), [w, h, d, round]);
    return <Part geometry={geometry} at={at} turn={turn} colour={colour} />;
};
const Tube = ({ r, length, at, turn = [0, 0, 0], colour, top = r, sides = 18 }) => {
    const geometry = useMemo(() => new THREE.CylinderGeometry(top, r, length, sides), [r, top, length, sides]);
    return <Part geometry={geometry} at={at} turn={turn} colour={colour} />;
};
/* A side view (x forward, y up) given thickness across the jeep */
const Panel = ({ draw, width, colour, bevel = 0.035 }) => {
    const geometry = useMemo(() => {
        const shape = new THREE.Shape();
        draw(shape);
        return new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 12 })
            .translate(0, 0, -(width / 2 - bevel)).rotateY(-Math.PI / 2);
    }, [draw, width, bevel]);
    return <Part geometry={geometry} colour={colour} />;
};
const lower = (s) => {
    s.moveTo(-1.86, 0.62); s.lineTo(-1.76, 0.52); s.lineTo(-1.77, 0.52);
    s.absarc(-1.18, 0.5, 0.58, Math.PI, 0, true);
    s.lineTo(0.6, 0.47);
    s.absarc(1.18, 0.5, 0.58, Math.PI, 0, true);
    s.lineTo(1.82, 0.55); s.lineTo(1.84, 1.04);
    s.quadraticCurveTo(1.84, 1.17, 1.66, 1.18);
    s.lineTo(0.68, 1.25); s.lineTo(-1.86, 1.25);
    s.closePath();
};
const cabin = (s) => {
    s.moveTo(0.66, 1.22); s.lineTo(0.38, 1.9); s.quadraticCurveTo(0.35, 1.95, 0.28, 1.95);
    s.lineTo(-1.76, 1.97); s.quadraticCurveTo(-1.84, 1.97, -1.85, 1.9); s.lineTo(-1.87, 1.22);
    s.closePath();
};
const Glass = ({ size, at, turn }) => (
    <mesh position={at} rotation={turn}><boxGeometry args={size} /><meshStandardMaterial color="#10191c" roughness={0.06} metalness={0.2} envMapIntensity={1.5} /></mesh>
);

const wheelParts = () => {
    // Tyre: a real cross-section, spun round, with blocks of tread standing proud
    const tyre = new THREE.LatheGeometry([[0.25, -0.12], [0.33, -0.145], [0.42, -0.14], [0.452, -0.11], [0.455, 0], [0.452, 0.11], [0.42, 0.14], [0.33, 0.145], [0.25, 0.12]].map(([r, y]) => new THREE.Vector2(r, y)), 32).rotateZ(Math.PI / 2);
    const tread = [];
    for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        for (const side of [-1, 1]) tread.push(new THREE.BoxGeometry(0.1, 0.03, 0.062).translate(side * 0.082, 0.458, 0).rotateX(a + side * 0.06));
    }
    return { tyre, tread };
};
const Wheel = ({ x, z, groupRef, spinRef }) => {
    const { tyre, tread } = useMemo(() => wheelParts(), []);
    const out = Math.sign(x);
    return (
        <group position={[x, 0.46, z]} ref={groupRef}>
            <group ref={spinRef}>
                <Baked roughness={0.95}>
                    <Part geometry={tyre} colour="#1e1d1c" />
                    {tread.map((g, i) => <Part key={i} geometry={g} colour="#242322" />)}
                </Baked>
                <Baked roughness={0.42} metalness={0.35} worn={false}>
                    <Tube r={0.262} length={0.15} at={[0, 0, 0]} turn={[0, 0, Math.PI / 2]} colour="#bdb7a6" sides={28} />
                    <Tube r={0.235} length={0.02} at={[out * 0.078, 0, 0]} turn={[0, 0, Math.PI / 2]} colour="#8a867a" sides={28} />
                    <Tube r={0.095} length={0.2} at={[out * 0.03, 0, 0]} turn={[0, 0, Math.PI / 2]} colour="#c9c3b2" />
                    {Array.from({ length: 8 }, (_, i) => <Tube key={i} r={0.03} length={0.026} at={[out * 0.08, Math.cos(i * 0.785) * 0.18, Math.sin(i * 0.785) * 0.18]} turn={[0, 0, Math.PI / 2]} colour="#22211f" sides={10} />)}
                    {Array.from({ length: 5 }, (_, i) => <Tube key={i} r={0.016} length={0.03} at={[out * 0.125, Math.cos(i * 1.257) * 0.062, Math.sin(i * 1.257) * 0.062]} turn={[0, 0, Math.PI / 2]} colour="#5b5952" sides={6} />)}
                </Baked>
            </group>
        </group>
    );
};

/* Dust off the wheels: soft sprites that grow, drift and fade */
const PUFFS = 90;
const Dust = ({ sim, env }) => {
    const points = useRef(), store = useRef({ next: 0, wait: 0, items: Array.from({ length: PUFFS }, () => ({ life: 0, x: 0, y: -99, z: 0, vx: 0, vz: 0, strength: 0 })) });
    const [map] = useMemo(() => [puffTexture()], []);
    useEffect(() => () => map.dispose(), [map]);
    const arrays = useMemo(() => ({ place: new Float32Array(PUFFS * 3), look: new Float32Array(PUFFS * 2) }), []);
    const uniforms = useMemo(() => ({ map: { value: map }, light: { value: 1 }, scale: { value: 500 } }), [map]);
    useFrame(({ size, gl, camera }, raw) => {
        const dt = Math.min(raw, 0.05), s = sim.current, d = store.current, v = Math.hypot(s.vx, s.vz);
        d.wait -= dt * (v + s.slip * 4);
        if ((v > 3.4 || s.slip > 1) && d.wait < 0) {
            d.wait = 0.55;
            const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
            for (const side of [0.74, -0.74]) {
                const x = s.x - fx * 1.3 + fz * side, z = s.z - fz * 1.3 - fx * side;
                Object.assign(d.items[d.next], { life: 1, x, z, y: heightAt(x, z) + 0.15, vx: s.vx * 0.16 + (Math.random() - 0.5) * 0.9, vz: s.vz * 0.16 + (Math.random() - 0.5) * 0.9, strength: Math.min(1, v / 13 + s.slip * 0.22) * (s.rough > 0.5 ? 0.42 : 1) });
                d.next = (d.next + 1) % PUFFS;
            }
        }
        d.items.forEach((p, i) => {
            p.life = Math.max(0, p.life - dt * 0.72);
            p.x += p.vx * dt; p.z += p.vz * dt; p.y += dt * 0.5;
            points.current.geometry.attributes.position.setXYZ(i, p.x, p.y, p.z);
            points.current.geometry.attributes.look.setXY(i, 0.7 + (1 - p.life) * 2.9, p.life * Math.min(1, (1 - p.life) * 9) * p.strength * 0.5);
        });
        points.current.geometry.attributes.position.needsUpdate = true;
        points.current.geometry.attributes.look.needsUpdate = true;
        points.current.material.uniforms.scale.value = (size.height * gl.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
        points.current.material.uniforms.light.value = 1 - env.current.night * 0.82;
    });
    return (
        <points ref={points} frustumCulled={false} renderOrder={4}>
            <bufferGeometry><bufferAttribute attach="attributes-position" args={[arrays.place, 3]} /><bufferAttribute attach="attributes-look" args={[arrays.look, 2]} /></bufferGeometry>
            <shaderMaterial transparent depthWrite={false} uniforms={uniforms}
                vertexShader="attribute vec2 look; uniform float scale; varying float a; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); a = look.y * smoothstep(1.5, 5.0, -p.z); gl_PointSize = look.x * scale / max(1.0, -p.z); gl_Position = projectionMatrix * p; }"
                fragmentShader="uniform sampler2D map; uniform float light; varying float a; void main(){ gl_FragColor = vec4(vec3(0.60, 0.47, 0.33) * light, texture2D(map, gl_PointCoord).a * a); if (gl_FragColor.a < 0.004) discard;
                #include <colorspace_fragment>
                }" />
        </points>
    );
};

/* Dark streaks where the wheels lock or slide */
const MARKS = 260;
const Marks = ({ sim }) => {
    const ref = useRef(), last = useRef({ x: 0, z: 0, next: 0 });
    const o = useMemo(() => new THREE.Object3D(), []);
    useLayoutEffect(() => { o.scale.setScalar(0); o.updateMatrix(); for (let i = 0; i < MARKS; i++) ref.current.setMatrixAt(i, o.matrix); }, [o]);
    useFrame(() => {
        const s = sim.current, l = last.current, moved = Math.hypot(s.x - l.x, s.z - l.z);
        if (moved < 0.34) return;
        const sliding = s.driving && moved < 2 && (s.slip > 1.1 || (s.braking && Math.abs(s.speed) > 2.5));
        const way = Math.atan2(s.x - l.x, s.z - l.z);
        l.x = s.x; l.z = s.z;
        if (!sliding) return;
        const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
        for (const side of [0.75, -0.75]) {
            const x = s.x - fx * 1.18 + fz * side, z = s.z - fz * 1.18 - fx * side;
            const rise = (heightAt(x + Math.sin(way) * 0.3, z + Math.cos(way) * 0.3) - heightAt(x - Math.sin(way) * 0.3, z - Math.cos(way) * 0.3)) / 0.6;
            o.position.set(x, heightAt(x, z) + 0.045, z);
            o.rotation.set(-Math.atan(rise), way, 0, 'YXZ');
            o.scale.set(1, 1, moved / 0.34);
            o.updateMatrix();
            ref.current.setMatrixAt(l.next, o.matrix);
            l.next = (l.next + 1) % MARKS;
        }
        ref.current.instanceMatrix.needsUpdate = true;
    });
    return <instancedMesh ref={ref} args={[undefined, undefined, MARKS]} frustumCulled={false} renderOrder={1}><boxGeometry args={[0.23, 0.004, 0.37]} /><meshBasicMaterial color="#1a120b" transparent opacity={0.34} depthWrite={false} /></instancedMesh>;
};

/* A hill-station Land Rover with luggage on the roof */
const Jeep = ({ sim, env }) => {
    const root = useRef(), body = useRef(), beam = useRef(), target = useRef();
    const wheels = useRef([]), spins = useRef([]), lamps = useRef([]), tails = useRef([]);
    useLayoutEffect(() => { beam.current.target = target.current; }, []);
    useFrame(({ clock }) => {
        const s = sim.current, n = env.current.night;
        root.current.position.set(s.x, s.y, s.z);
        root.current.rotation.set(s.nose, s.heading, s.bank, 'YXZ');
        body.current.rotation.set(s.pitch - s.nose, 0, s.roll - s.bank);
        // The idle shake of an old diesel
        body.current.position.y = Math.sin(clock.elapsedTime * 62) * 0.0022 * (1.2 - s.rpm);
        wheels.current.forEach((w, i) => {
            w.position.y = 0.46 + s.lift[i];
            if (i < 2) w.rotation.y = s.steer * (0.56 - Math.min(0.38, Math.abs(s.speed) * 0.026));
        });
        spins.current.forEach((w) => { w.rotation.x = s.wheel; });
        beam.current.intensity = n * 1100; // lamps are never hidden: adding one rebuilds every shader and freezes the page
        lamps.current.forEach((l) => { l.emissiveIntensity = 0.12 + n * 4; });
        tails.current.forEach((l) => { l.emissiveIntensity = s.braking ? 3.4 : 0.1 + n * 0.9; });
    });
    return (
        <>
            <group ref={root}>
                <group ref={body}>
                    <Baked roughness={0.34} metalness={0.25} worn={false}>
                        <Panel draw={lower} width={1.62} colour={PAINT} />
                        <Panel draw={cabin} width={1.46} colour={CREAM} bevel={0.05} />
                        <Block size={[1.22, 0.06, 0.96]} at={[0, 1.215, 1.16]} turn={[0.07, 0, 0]} colour={PAINT} round={0.03} />
                        {[0.826, -0.826].map((x) => <group key={x}>
                            <Block size={[0.012, 0.66, 0.014]} at={[x, 0.9, 0.58]} colour="#0f2f2a" round={0.004} />
                            <Block size={[0.012, 0.72, 0.014]} at={[x, 0.9, -0.34]} colour="#0f2f2a" round={0.004} />
                            <Block size={[0.014, 0.014, 3.3]} at={[x, 1.13, -0.1]} colour="#28695e" round={0.005} />
                        </group>)}
                    </Baked>
                    <Baked roughness={0.8} worn={false}>
                        {/* Arches, sills, grille, mirrors: everything that is black rubber or bare steel */}
                        {[0.8, -0.8].map((x) => [1.18, -1.18].map((z) => Array.from({ length: 9 }, (_, i) => {
                            const a = (i / 8) * Math.PI;
                            return <Block key={`${x}${z}${i}`} size={[0.13, 0.05, 0.25]} at={[x + Math.sign(x) * 0.05, 0.5 + Math.sin(a) * 0.6, z + Math.cos(a) * 0.6]} turn={[Math.PI / 2 - a, 0, 0]} colour={BLACK} round={0.02} />;
                        })))}
                        <Block size={[1.74, 0.17, 0.2]} at={[0, 0.56, 1.93]} colour={BLACK} />
                        <Block size={[1.66, 0.14, 0.16]} at={[0, 0.56, -1.95]} colour={BLACK} />
                        <Block size={[1.5, 0.1, 3.2]} at={[0, 0.45, 0]} colour={BLACK} />
                        {[0.84, -0.84].map((x) => <Block key={x} size={[0.1, 0.08, 1.1]} at={[x, 0.46, 0]} colour={BLACK} />)}
                        <Block size={[0.82, 0.38, 0.04]} at={[0, 0.9, 1.86]} colour="#101110" />
                        {Array.from({ length: 6 }, (_, i) => <Block key={i} size={[0.8, 0.018, 0.03]} at={[0, 0.76 + i * 0.056, 1.885]} colour="#4b4d4c" round={0.006} />)}
                        {[0.93, -0.93].map((x) => <Block key={x} size={[0.2, 0.19, 0.06]} at={[x, 1.38, 0.62]} colour={BLACK} />)}
                        <Tube r={0.045} length={1.1} at={[-0.79, 1.5, 0.5]} turn={[-0.38, 0, 0]} colour={BLACK} sides={10} />
                        <Block size={[0.13, 0.2, 0.15]} at={[-0.79, 2.03, 0.26]} colour={BLACK} />
                        {[0.826, -0.826].map((x) => [-0.18, 0.66 - 0.94].map((z) => <Block key={`${x}${z}`} size={[0.03, 0.03, 0.15]} at={[x, 1.06, z]} colour={BLACK} round={0.01} />))}
                        {/* Roof rack */}
                        {[0.66, -0.66].map((x) => <Tube key={x} r={0.022} length={1.95} at={[x, 2.14, -0.72]} turn={[Math.PI / 2, 0, 0]} colour={BLACK} sides={8} />)}
                        {[0.25, -0.24, -0.72, -1.2, -1.69].map((z) => <Tube key={z} r={0.02} length={1.34} at={[0, 2.05, z]} turn={[0, 0, Math.PI / 2]} colour={BLACK} sides={8} />)}
                        {[0.66, -0.66].map((x) => [0.25, -0.72, -1.69].map((z) => <Tube key={`${x}${z}`} r={0.018} length={0.18} at={[x, 2.06, z]} colour={BLACK} sides={8} />))}
                    </Baked>
                    <Baked roughness={0.95}>
                        <Block size={[0.66, 0.3, 0.86]} at={[-0.28, 2.22, -0.24]} colour="#7d4b2c" turn={[0, 0.05, 0]} />
                        {[-0.48, -0.02].map((z) => <Block key={z} size={[0.68, 0.31, 0.05]} at={[-0.28, 2.222, z]} colour="#4a2c1a" turn={[0, 0.05, 0]} round={0.01} />)}
                        <Block size={[0.5, 0.24, 0.62]} at={[0.36, 2.19, -0.32]} colour="#96793f" turn={[0, -0.12, 0]} round={0.06} />
                        <Tube r={0.17} length={1.12} at={[0, 2.23, -1.12]} turn={[0, 0, Math.PI / 2]} colour="#8c3a2b" />
                        {[-0.3, 0.3].map((x) => <Tube key={x} r={0.176} length={0.05} at={[x, 2.23, -1.12]} turn={[0, 0, Math.PI / 2]} colour="#3a2a20" />)}
                        <Block size={[0.5, 0.12, 0.02]} at={[-0.5, 0.74, -1.9]} colour="#e9e4d2" round={0.008} />
                        <Tube r={0.4} length={0.24} at={[0.12, 1.16, -1.99]} turn={[Math.PI / 2, 0, 0]} colour="#1f1e1d" sides={28} />
                        <Tube r={0.23} length={0.26} at={[0.12, 1.16, -1.99]} turn={[Math.PI / 2, 0, 0]} colour="#aaa491" sides={24} />
                    </Baked>
                    {/* Glass sits a hair outside the cabin panels */}
                    {[0.731, -0.731].map((x) => <group key={x}>
                        <Glass size={[0.014, 0.46, 0.66]} at={[x, 1.58, 0.08]} /><Glass size={[0.014, 0.46, 0.72]} at={[x, 1.58, -0.74]} /><Glass size={[0.014, 0.4, 0.52]} at={[x, 1.61, -1.48]} />
                    </group>)}
                    <Glass size={[1.24, 0.56, 0.014]} at={[0, 1.57, 0.583]} turn={[-0.39, 0, 0]} />
                    <Glass size={[1.1, 0.42, 0.014]} at={[0, 1.62, -1.928]} turn={[0.03, 0, 0]} />
                    {[0.6, -0.6].map((x, i) => (
                        <group key={x} position={[x, 0.93, 1.85]} rotation={[Math.PI / 2, 0, 0]}>
                            <mesh><cylinderGeometry args={[0.15, 0.15, 0.06, 24]} /><meshStandardMaterial color={STEEL} metalness={0.9} roughness={0.25} /></mesh>
                            <mesh position={[0, 0.035, 0]}><cylinderGeometry args={[0.122, 0.122, 0.03, 24]} /><meshStandardMaterial ref={(m) => { if (m) lamps.current[i] = m; }} color="#eef0ea" emissive="#ffe2a8" roughness={0.1} /></mesh>
                        </group>
                    ))}
                    {[0.7, -0.7].map((x) => <mesh key={x} position={[x, 0.72, 1.878]}><boxGeometry args={[0.12, 0.07, 0.03]} /><meshStandardMaterial color="#d9822b" roughness={0.3} /></mesh>)}
                    {[0.7, -0.7].map((x, i) => <mesh key={x} position={[x, 0.86, -1.9]}><boxGeometry args={[0.13, 0.22, 0.03]} /><meshStandardMaterial ref={(m) => { if (m) tails.current[i] = m; }} color="#8d1a12" emissive="#ff2a16" roughness={0.3} /></mesh>)}
                </group>
                {[[0.75, 1.18], [-0.75, 1.18], [0.75, -1.18], [-0.75, -1.18]].map(([x, z], i) => (
                    <Wheel key={i} x={x} z={z} groupRef={(g) => { if (g) wheels.current[i] = g; }} spinRef={(g) => { if (g) spins.current[i] = g; }} />
                ))}
                <spotLight ref={beam} position={[0, 1.1, 1.95]} angle={0.52} penumbra={0.8} distance={42} decay={1.6} color="#ffe2b0" />
                <object3D ref={target} position={[0, -0.2, 12]} />
            </group>
            <Marks sim={sim} />
            <Dust sim={sim} env={env} />
        </>
    );
};

export default Jeep;
