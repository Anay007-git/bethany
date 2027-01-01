import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { heightAt } from './land';
import Baked from './Baked';

const STILL = { still: true };
const Block = ({ size, at, colour, turn, round = 0.08, glass = false }) => {
    const [w, h, d] = size;
    const geometry = useMemo(() => new RoundedBoxGeometry(w, h, d, 3, Math.min(round, w / 2, h / 2, d / 2)), [w, h, d, round]);
    return (
        <mesh geometry={geometry} position={at} rotation={turn} userData={glass ? undefined : STILL}>
            <meshStandardMaterial color={colour} roughness={glass ? 0.15 : 0.6} metalness={glass ? 0.3 : 0} />
        </mesh>
    );
};

const Wheel = ({ x, z, wheelRef, steerRef }) => (
    <group position={[x, 0.46, z]} ref={steerRef}>
        <group ref={wheelRef}>
            <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.46, 0.46, 0.34, 20]} />
                <meshStandardMaterial color="#22211f" roughness={0.9} />
            </mesh>
            <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.24, 0.24, 0.37, 8]} />
                <meshStandardMaterial color="#efe6d2" roughness={0.5} flatShading />
            </mesh>
        </group>
    </group>
);

const PUFFS = 26;
const Dust = ({ sim }) => {
    const mesh = useRef();
    const store = useRef({ next: 0, wait: 0, items: Array.from({ length: PUFFS }, () => ({ life: 0, x: 0, y: -50, z: 0 })) });
    const o = useMemo(() => new THREE.Object3D(), []);
    useFrame((_, raw) => {
        const dt = Math.min(raw, 0.05), s = sim.current, d = store.current;
        d.wait -= dt * Math.abs(s.speed);
        if (Math.abs(s.speed) > 4 && d.wait < 0) {
            d.wait = 0.8;
            const side = d.next % 2 ? 0.7 : -0.7, fx = Math.sin(s.heading), fz = Math.cos(s.heading);
            const x = s.x - fx * 1.5 + fz * side, z = s.z - fz * 1.5 - fx * side;
            Object.assign(d.items[d.next], { life: 1, x, z, y: heightAt(x, z) + 0.2 });
            d.next = (d.next + 1) % PUFFS;
        }
        d.items.forEach((p, i) => {
            p.life = Math.max(0, p.life - dt * 1.3);
            p.y += dt * 0.6;
            o.position.set(p.x, p.y, p.z);
            o.scale.setScalar(p.life > 0 ? Math.sin(p.life * Math.PI) * 0.42 + 0.001 : 0.0001);
            o.updateMatrix();
            mesh.current.setMatrixAt(i, o.matrix);
        });
        mesh.current.instanceMatrix.needsUpdate = true;
    });
    return (
        <instancedMesh ref={mesh} args={[undefined, undefined, PUFFS]} frustumCulled={false}>
            <icosahedronGeometry args={[1, 1]} />
            <meshStandardMaterial color="#e6c9a2" roughness={1} transparent opacity={0.6} depthWrite={false} />
        </instancedMesh>
    );
};

/* A hill-station Land Rover with luggage on the roof */
const Jeep = ({ sim, env }) => {
    const root = useRef(), body = useRef(), beam = useRef(), target = useRef();
    const spins = useRef([]), steers = useRef([]), lamps = useRef([]);
    useLayoutEffect(() => { beam.current.target = target.current; }, []);
    useFrame(() => {
        const s = sim.current;
        root.current.position.set(s.x, s.y, s.z);
        root.current.rotation.set(s.pitch, s.heading, s.roll, 'YXZ');
        body.current.rotation.set(s.bounce, 0, s.lean);
        body.current.position.y = Math.sin(s.wheel * 1.3) * 0.012 * Math.min(1, Math.abs(s.speed) / 4);
        spins.current.forEach((w) => { w.rotation.x = s.wheel; });
        steers.current.forEach((w) => { w.rotation.y = s.steer * 0.5; });
        beam.current.intensity = env.current.night * 420;
        beam.current.visible = env.current.night > 0.01;
        lamps.current.forEach((l) => { l.emissiveIntensity = 0.25 + env.current.night * 3; });
    });
    return (
        <>
            <group ref={root}>
                <group ref={body}><Baked>
                    <Block size={[1.62, 0.5, 3.5]} at={[0, 0.82, 0]} colour="#1f6f68" round={0.14} />
                    <Block size={[1.56, 0.34, 1.1]} at={[0, 1.16, 1.12]} colour="#1f6f68" round={0.12} />
                    <Block size={[1.5, 0.74, 2.1]} at={[0, 1.42, -0.55]} colour="#2c3f46" glass round={0.1} />
                    {[0.72, -0.72].map((x) => [0.45, -0.5, -1.55].map((z) => <Block key={`${x}${z}`} size={[0.1, 0.78, 0.12]} at={[x, 1.42, z]} colour="#f3ead6" round={0.03} />))}
                    <Block size={[1.66, 0.13, 2.3]} at={[0, 1.84, -0.55]} colour="#f3ead6" round={0.06} />
                    <Block size={[1.7, 0.16, 0.16]} at={[0, 0.62, 1.84]} colour="#d8d2c4" />
                    <Block size={[1.7, 0.16, 0.16]} at={[0, 0.62, -1.84]} colour="#d8d2c4" />
                    <Block size={[0.8, 0.3, 0.06]} at={[0, 1.1, 1.69]} colour="#163f3c" />
                    {[0.8, -0.8].map((x) => [1.18, -1.18].map((z) => <Block key={`${x}${z}`} size={[0.24, 0.16, 1.16]} at={[x, 1, z]} colour="#195a55" round={0.07} />))}
                    {[0.56, -0.56].map((x, i) => (
                        <mesh key={x} position={[x, 1.1, 1.68]} rotation={[Math.PI / 2, 0, 0]}>
                            <cylinderGeometry args={[0.15, 0.15, 0.1, 18]} />
                            <meshStandardMaterial ref={(m) => { if (m) lamps.current[i] = m; }} color="#fff3cf" emissive="#ffdf9a" />
                        </mesh>
                    ))}
                    {[0.66, -0.66].map((x) => <Block key={x} size={[0.16, 0.2, 0.06]} at={[x, 0.95, -1.77]} colour="#c33d2b" />)}
                    <Block size={[0.74, 0.36, 0.9]} at={[-0.34, 2.1, -0.15]} colour="#a9653b" turn={[0, 0.06, 0]} />
                    <Block size={[0.58, 0.28, 0.7]} at={[0.42, 2.06, -0.25]} colour="#d9a441" turn={[0, -0.14, 0]} />
                    <mesh position={[0, 2.06, -1.15]} rotation={[0, 0, Math.PI / 2]} userData={STILL}>
                        <capsuleGeometry args={[0.17, 0.95, 6, 14]} />
                        <meshStandardMaterial color="#b8452f" roughness={0.8} />
                    </mesh>
                    <mesh position={[0, 1.2, -1.86]} rotation={[Math.PI / 2, 0, 0]} userData={STILL}>
                        <cylinderGeometry args={[0.42, 0.42, 0.22, 20]} />
                        <meshStandardMaterial color="#22211f" roughness={0.9} />
                    </mesh>
                </Baked></group>
                {[[0.78, 1.18], [-0.78, 1.18], [0.78, -1.18], [-0.78, -1.18]].map(([x, z], i) => (
                    <Wheel key={i} x={x} z={z} wheelRef={(g) => { if (g) spins.current[i] = g; }} steerRef={(g) => { if (g && i < 2) steers.current[i] = g; }} />
                ))}
                <spotLight ref={beam} position={[0, 1.2, 1.7]} angle={0.5} penumbra={0.7} distance={30} decay={1.6} color="#ffe2a8" />
                <object3D ref={target} position={[0, -0.4, 12]} />
            </group>
            <Dust sim={sim} />
        </>
    );
};

export default Jeep;
