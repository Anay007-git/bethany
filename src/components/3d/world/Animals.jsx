import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { heightAt } from './land';
import { WILDLIFE } from './wildlife';

const Part = ({ pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], color, geo, args, rough = 0.85, metal = 0 }) => (
    <mesh position={pos} rotation={rot} scale={scale} castShadow={false}>
        {geo === 'box' && <boxGeometry args={args} />}
        {geo === 'cyl' && <cylinderGeometry args={args} />}
        {geo === 'cone' && <coneGeometry args={args} />}
        {(!geo || geo === 'sphere') && <sphereGeometry args={args} />}
        <meshStandardMaterial color={color} roughness={rough} metalness={metal} />
    </mesh>
);

/* Soft golden pulsing beacon ring beneath ground wildlife while driving */
const SpotBeacon = ({ animal, sim, spottedRef }) => {
    const mat = useRef();
    const geometry = useMemo(() => {
        const g = new THREE.RingGeometry(1.55, 1.72, 36, 1).rotateX(-Math.PI / 2);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, heightAt(animal.x + p.getX(i), animal.z + p.getZ(i)) + 0.14);
        return g;
    }, [animal]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    useFrame(({ clock }, dt) => {
        const s = sim.current;
        const found = spottedRef.current?.includes(animal.id);
        const target = !s.driving || found ? 0 : 0.24 + Math.sin(clock.elapsedTime * 3.1 + animal.angle * 2) * 0.14;
        mat.current.opacity += (target - mat.current.opacity) * (1 - Math.exp(-dt * 6));
    });
    return (
        <mesh geometry={geometry} position={[animal.x, 0, animal.z]}>
            <meshBasicMaterial ref={mat} color="#8fe8b8" transparent opacity={0} depthWrite={false} />
        </mesh>
    );
};

/* Barking Deer (Indian Muntjac / Kakar): tawny coat, tiny curved antlers, grazing head bob */
const BarkingDeer = ({ animal, sim }) => {
    const root = useRef(), head = useRef(), legs = useRef([]);
    useFrame(({ clock }) => {
        const t = clock.elapsedTime, offset = Math.sin(t * animal.speed) * animal.patrol;
        const px = animal.x + animal.tx * offset, pz = animal.z + animal.tz * offset;
        const dir = Math.cos(t * animal.speed) >= 0 ? 1 : -1;
        root.current.position.set(px, heightAt(px, pz), pz);
        const dist = Math.hypot(sim.current.x - px, sim.current.z - pz);
        if (dist < 10) {
            // Looks up alertly at the passing jeep
            root.current.rotation.y = Math.atan2(sim.current.x - px, sim.current.z - pz);
            head.current.rotation.x = -0.15 + Math.sin(t * 2.5) * 0.05;
        } else {
            root.current.rotation.y = Math.atan2(animal.tx * dir, animal.tz * dir);
            head.current.rotation.x = Math.max(0, Math.sin(t * 0.7)) * 0.65 - 0.12;
        }
        const stride = dist < 10 ? 0 : Math.sin(t * 3.8) * 0.32;
        legs.current.forEach((leg, i) => { if (leg) leg.rotation.x = (i === 0 || i === 3 ? stride : -stride); });
    });
    return (
        <group ref={root}>
            {/* Body */}
            <Part pos={[0, 0.78, 0]} scale={[0.72, 0.68, 1.35]} args={[0.38, 12, 10]} color="#b8662e" />
            <Part pos={[0, 0.64, 0]} scale={[0.58, 0.42, 1.1]} args={[0.32, 10, 8]} color="#f0dfbe" />
            {/* Short white tail */}
            <Part pos={[0, 0.86, -0.5]} rot={[0.5, 0, 0]} scale={[0.6, 1, 0.6]} args={[0.11, 8, 6]} color="#f5eedd" />
            {/* Legs */}
            {[[-0.17, 0.34], [0.17, 0.34], [-0.17, -0.32], [0.17, -0.32]].map(([lx, lz], i) => (
                <group key={i} ref={(el) => { legs.current[i] = el; }} position={[lx, 0.65, lz]}>
                    <Part geo="cyl" pos={[0, -0.32, 0]} args={[0.042, 0.032, 0.64, 7]} color="#9d5224" />
                    <Part geo="cyl" pos={[0, -0.62, 0]} args={[0.036, 0.038, 0.08, 7]} color="#2d2018" />
                </group>
            ))}
            {/* Neck & head */}
            <group ref={head} position={[0, 0.92, 0.36]}>
                <Part geo="cyl" pos={[0, 0.25, 0.12]} rot={[0.45, 0, 0]} args={[0.1, 0.14, 0.56, 8]} color="#b8662e" />
                <Part pos={[0, 0.52, 0.32]} scale={[0.68, 0.62, 1.15]} args={[0.21, 10, 8]} color="#bf6d34" />
                <Part pos={[0, 0.48, 0.53]} args={[0.048, 8, 6]} color="#1b1411" />
                {/* Ears */}
                <Part pos={[-0.14, 0.67, 0.22]} rot={[0.2, 0, 0.45]} scale={[0.5, 1.4, 0.35]} args={[0.11, 8, 6]} color="#a75622" />
                <Part pos={[0.14, 0.67, 0.22]} rot={[0.2, 0, -0.45]} scale={[0.5, 1.4, 0.35]} args={[0.11, 8, 6]} color="#a75622" />
                {/* Short muntjac antlers */}
                <Part geo="cyl" pos={[-0.08, 0.72, 0.28]} rot={[-0.25, 0, 0.25]} args={[0.015, 0.025, 0.24, 6]} color="#dfd2ba" />
                <Part geo="cyl" pos={[0.08, 0.72, 0.28]} rot={[-0.25, 0, -0.25]} args={[0.015, 0.025, 0.24, 6]} color="#dfd2ba" />
            </group>
        </group>
    );
};

/* Himalayan Black Bear (Bhalu): heavy charcoal silhouette + unmistakable white chest crescent */
const BlackBear = ({ animal, sim }) => {
    const root = useRef(), legs = useRef([]), head = useRef();
    useFrame(({ clock }) => {
        const t = clock.elapsedTime, offset = Math.sin(t * animal.speed) * animal.patrol;
        const px = animal.x + animal.tx * offset, pz = animal.z + animal.tz * offset;
        const dir = Math.cos(t * animal.speed) >= 0 ? 1 : -1;
        root.current.position.set(px, heightAt(px, pz), pz);
        root.current.rotation.y = Math.atan2(animal.tx * dir, animal.tz * dir);
        const lumber = Math.sin(t * 2.2) * 0.24;
        legs.current.forEach((leg, i) => { if (leg) leg.rotation.x = i === 0 || i === 3 ? lumber : -lumber; });
        const dist = Math.hypot(sim.current.x - px, sim.current.z - pz);
        head.current.rotation.y = dist < 12 ? Math.sin(t * 1.4) * 0.28 : Math.sin(t * 0.8) * 0.14;
    });
    return (
        <group ref={root}>
            <Part pos={[0, 0.92, 0]} scale={[1.05, 0.92, 1.45]} args={[0.62, 12, 10]} color="#1d2124" />
            <Part pos={[0, 1.02, 0.42]} scale={[0.92, 0.85, 0.78]} args={[0.56, 12, 10]} color="#22272b" />
            {/* Iconic pale cream V-shaped chest patch */}
            <Part pos={[-0.14, 0.96, 0.82]} rot={[0.1, 0, -0.45]} scale={[0.42, 1.1, 0.25]} args={[0.2, 8, 6]} color="#efe8d5" />
            <Part pos={[0.14, 0.96, 0.82]} rot={[0.1, 0, 0.45]} scale={[0.42, 1.1, 0.25]} args={[0.2, 8, 6]} color="#efe8d5" />
            {/* Legs */}
            {[[-0.36, 0.46], [0.36, 0.46], [-0.36, -0.48], [0.36, -0.48]].map(([lx, lz], i) => (
                <group key={i} ref={(el) => { legs.current[i] = el; }} position={[lx, 0.68, lz]}>
                    <Part geo="cyl" pos={[0, -0.34, 0]} args={[0.18, 0.16, 0.68, 8]} color="#171a1d" />
                </group>
            ))}
            {/* Head */}
            <group ref={head} position={[0, 1.18, 0.88]}>
                <Part scale={[1.05, 0.92, 1.02]} args={[0.38, 12, 10]} color="#1d2124" />
                <Part pos={[0, -0.07, 0.34]} scale={[0.75, 0.62, 0.75]} args={[0.2, 10, 8]} color="#9d8d78" />
                <Part pos={[0, -0.02, 0.48]} args={[0.07, 8, 6]} color="#0f0f10" />
                {/* Large rounded Himalayan black bear ears */}
                <Part pos={[-0.27, 0.3, -0.04]} args={[0.13, 8, 8]} color="#1d2124" />
                <Part pos={[0.27, 0.3, -0.04]} args={[0.13, 8, 8]} color="#1d2124" />
            </group>
        </group>
    );
};

/* Red Panda (Habre): russet body, white face mask, thick ringed bushy tail on a mossy log */
const RedPanda = ({ animal, sim }) => {
    const body = useRef(), tail = useRef();
    const baseY = useMemo(() => heightAt(animal.x, animal.z), [animal]);
    useFrame(({ clock }) => {
        const t = clock.elapsedTime;
        body.current.rotation.y = Math.atan2(sim.current.x - animal.x, sim.current.z - animal.z) * 0.35 + Math.sin(t * animal.speed) * 0.45;
        body.current.position.y = 0.78 + Math.sin(t * 2.1) * 0.03;
        tail.current.rotation.z = Math.sin(t * 2.3) * 0.22;
        tail.current.rotation.x = -0.35 + Math.sin(t * 1.4) * 0.08;
    });
    return (
        <group position={[animal.x, baseY, animal.z]} rotation={[0, -animal.angle + Math.PI / 2, 0]}>
            {/* Mossy fallen log & bamboo stems */}
            <Part geo="cyl" pos={[0, 0.32, 0]} rot={[0, 0, Math.PI / 2]} args={[0.3, 0.36, 3.2, 9]} color="#5e432b" />
            <Part geo="cyl" pos={[-1.1, 1.35, -0.55]} rot={[0.08, 0, 0.12]} args={[0.045, 0.055, 2.7, 6]} color="#6f8b3c" />
            <Part geo="cyl" pos={[1.15, 1.2, -0.45]} rot={[-0.06, 0, -0.15]} args={[0.04, 0.05, 2.4, 6]} color="#5b7a31" />
            {/* Red panda */}
            <group ref={body} position={[0, 0.78, 0]}>
                <Part scale={[0.85, 0.72, 1.35]} args={[0.34, 12, 10]} color="#c4471f" />
                <Part pos={[0, -0.14, 0]} scale={[0.72, 0.45, 1.1]} args={[0.3, 10, 8]} color="#2b1710" />
                {/* Dark legs */}
                {[[-0.18, 0.24], [0.18, 0.24], [-0.18, -0.26], [0.18, -0.26]].map(([lx, lz], i) => (
                    <Part key={i} geo="cyl" pos={[lx, -0.22, lz]} args={[0.085, 0.075, 0.32, 7]} color="#2b1710" />
                ))}
                {/* Head + white face mask */}
                <Part pos={[0, 0.14, 0.42]} scale={[1.12, 0.92, 0.94]} args={[0.25, 12, 10]} color="#c4471f" />
                <Part pos={[-0.12, 0.11, 0.56]} scale={[0.8, 0.65, 0.55]} args={[0.13, 8, 6]} color="#f6efe3" />
                <Part pos={[0.12, 0.11, 0.56]} scale={[0.8, 0.65, 0.55]} args={[0.13, 8, 6]} color="#f6efe3" />
                <Part pos={[0, 0.08, 0.63]} scale={[0.8, 0.62, 0.65]} args={[0.11, 8, 6]} color="#f6efe3" />
                <Part pos={[0, 0.1, 0.71]} args={[0.04, 7, 6]} color="#15100d" />
                {/* White-rimmed triangular ears */}
                <Part geo="cone" pos={[-0.17, 0.36, 0.36]} rot={[0.1, 0, 0.35]} args={[0.085, 0.19, 6]} color="#f6efe3" />
                <Part geo="cone" pos={[0.17, 0.36, 0.36]} rot={[0.1, 0, -0.35]} args={[0.085, 0.19, 6]} color="#f6efe3" />
                {/* Ringed bushy tail */}
                <group ref={tail} position={[0, 0.06, -0.44]}>
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                        <Part key={i} pos={[0, i * 0.06, -i * 0.17]} scale={[1, 0.92, 1.1]} args={[0.14 - i * 0.01, 10, 8]} color={i % 2 === 0 ? '#b83c17' : '#ebd1a7'} />
                    ))}
                </group>
            </group>
        </group>
    );
};

/* Himalayan Monal (Danphe): shimmering teal, cobalt and copper pheasant with bright crest */
const HimalayanMonal = ({ animal }) => {
    const root = useRef(), wingL = useRef(), wingR = useRef();
    useFrame(({ clock }) => {
        const t = clock.elapsedTime, offset = Math.sin(t * animal.speed) * animal.patrol;
        const px = animal.x + animal.tx * offset, pz = animal.z + animal.tz * offset;
        const dir = Math.cos(t * animal.speed) >= 0 ? 1 : -1;
        root.current.position.set(px, heightAt(px, pz) + Math.abs(Math.sin(t * 4.5)) * 0.05, pz);
        root.current.rotation.y = Math.atan2(animal.tx * dir, animal.tz * dir);
        const flap = Math.max(0, Math.sin(t * 1.1) - 0.72) * 2.2 * Math.sin(t * 16);
        wingL.current.rotation.z = flap;
        wingR.current.rotation.z = -flap;
    });
    return (
        <group ref={root} scale={[1.45, 1.45, 1.45]}>
            {/* Iridescent chest & copper back */}
            <Part pos={[0, 0.34, 0]} scale={[0.78, 0.72, 1.25]} args={[0.24, 12, 10]} color="#0f7c78" rough={0.35} metal={0.35} />
            <Part pos={[0, 0.43, -0.04]} scale={[0.7, 0.38, 0.95]} args={[0.22, 10, 8]} color="#b85624" rough={0.35} metal={0.35} />
            {/* Wings */}
            <group ref={wingL} position={[-0.17, 0.38, 0]}><Part scale={[0.3, 0.65, 1.1]} args={[0.2, 8, 6]} color="#1d3f8f" rough={0.3} metal={0.4} /></group>
            <group ref={wingR} position={[0.17, 0.38, 0]}><Part scale={[0.3, 0.65, 1.1]} args={[0.2, 8, 6]} color="#1d3f8f" rough={0.3} metal={0.4} /></group>
            {/* Rufous fan tail */}
            <Part pos={[0, 0.36, -0.44]} rot={[0.38, 0, 0]} scale={[1.3, 0.18, 1.4]} args={[0.22, 8, 6]} color="#c96b27" />
            {/* Neck, head & crest */}
            <Part geo="cyl" pos={[0, 0.56, 0.2]} rot={[0.3, 0, 0]} args={[0.08, 0.11, 0.28, 8]} color="#1ca17b" rough={0.3} metal={0.45} />
            <Part pos={[0, 0.69, 0.26]} args={[0.1, 10, 8]} color="#148c8a" rough={0.3} metal={0.45} />
            <Part geo="cone" pos={[0, 0.66, 0.39]} rot={[Math.PI / 2, 0, 0]} args={[0.032, 0.15, 6]} color="#e7b64a" />
            <Part geo="cyl" pos={[0, 0.84, 0.22]} rot={[-0.3, 0, 0]} args={[0.012, 0.01, 0.18, 5]} color="#1ba485" />
            <Part pos={[0, 0.92, 0.19]} args={[0.032, 6, 6]} color="#f0c94d" />
            {/* Legs */}
            <Part geo="cyl" pos={[-0.07, 0.11, 0]} args={[0.018, 0.018, 0.22, 5]} color="#c7a061" />
            <Part geo="cyl" pos={[0.07, 0.11, 0]} args={[0.018, 0.018, 0.22, 5]} color="#c7a061" />
        </group>
    );
};

/* Himalayan Langur: silver-cream fur, charcoal face mask, long arching tail on a ridge rock */
const HimalayanLangur = ({ animal, sim }) => {
    const body = useRef(), tail = useRef();
    const baseY = useMemo(() => heightAt(animal.x, animal.z), [animal]);
    useFrame(({ clock }) => {
        const t = clock.elapsedTime;
        const hop = Math.max(0, Math.sin(t * 2.4) - 0.65) * 0.55;
        body.current.position.y = 0.88 + hop;
        body.current.rotation.y = Math.atan2(sim.current.x - animal.x, sim.current.z - animal.z) * 0.45 + Math.sin(t * 0.8) * 0.2;
        tail.current.rotation.x = Math.sin(t * 1.9) * 0.18;
    });
    return (
        <group position={[animal.x, baseY, animal.z]}>
            {/* Mossy ridge boulder */}
            <Part scale={[1.35, 0.72, 1.15]} pos={[0, 0.26, 0]} args={[0.85, 9, 7]} color="#6f6a61" />
            <group ref={body} position={[0, 0.88, 0]}>
                <Part scale={[0.72, 1.05, 0.65]} args={[0.29, 10, 8]} color="#dfd7c8" />
                <Part pos={[0, 0.42, 0.08]} args={[0.19, 10, 8]} color="#ece6da" />
                {/* Dark face mask */}
                <Part pos={[0, 0.41, 0.22]} scale={[0.82, 0.78, 0.52]} args={[0.14, 8, 8]} color="#262321" />
                {/* Arms & legs */}
                <Part geo="cyl" pos={[-0.22, -0.05, 0.18]} rot={[0.55, 0, 0.2]} args={[0.055, 0.045, 0.58, 6]} color="#d7cfc0" />
                <Part geo="cyl" pos={[0.22, -0.05, 0.18]} rot={[0.55, 0, -0.2]} args={[0.055, 0.045, 0.58, 6]} color="#d7cfc0" />
                <Part geo="cyl" pos={[-0.14, -0.34, 0.14]} rot={[1.1, 0, 0.1]} args={[0.06, 0.05, 0.48, 6]} color="#d7cfc0" />
                <Part geo="cyl" pos={[0.14, -0.34, 0.14]} rot={[1.1, 0, -0.1]} args={[0.06, 0.05, 0.48, 6]} color="#d7cfc0" />
                {/* Sweeping curling tail */}
                <group ref={tail} position={[0, -0.18, -0.2]}>
                    {[0, 1, 2, 3, 4, 5, 6].map((i) => {
                        const a = i * 0.42;
                        return <Part key={i} pos={[0, Math.sin(a) * 0.62 + i * 0.06, -Math.cos(a) * 0.26 - i * 0.1]} args={[0.045, 6, 6]} color="#d4ccbc" />;
                    })}
                </group>
            </group>
        </group>
    );
};

/* Pair of Himalayan Griffons circling high on valley thermals */
const GriffonPair = ({ animal }) => {
    const birds = useRef([]), lefts = useRef([]), rights = useRef([]);
    useFrame(({ clock }) => {
        const t = clock.elapsedTime;
        birds.current.forEach((b, i) => {
            if (!b) return;
            const phase = t * animal.speed + i * Math.PI;
            const r = animal.patrol + i * 4;
            const x = animal.x + Math.cos(phase) * r, z = animal.z + Math.sin(phase) * r;
            const y = animal.altitude + i * 2.8 + Math.sin(t * 0.55 + i) * 1.4;
            b.position.set(x, y, z);
            b.rotation.set(0, -phase, -0.22);
            const glide = Math.sin(t * 1.8 + i * 2) * 0.08 + (Math.sin(t * 0.45 + i) > 0.72 ? Math.sin(t * 7) * 0.26 : 0);
            if (lefts.current[i]) lefts.current[i].rotation.z = glide;
            if (rights.current[i]) rights.current[i].rotation.z = -glide;
        });
    });
    return (
        <>
            {[0, 1].map((i) => (
                <group key={i} ref={(el) => { birds.current[i] = el; }}>
                    <Part scale={[0.45, 0.35, 1.3]} args={[0.45, 8, 6]} color="#5c4738" />
                    <Part pos={[0, 0.06, 0.58]} args={[0.22, 8, 6]} color="#ece3d0" />
                    <Part pos={[0, 0.02, -0.68]} scale={[1.2, 0.14, 0.9]} args={[0.38, 6, 5]} color="#3a2d24" />
                    <group ref={(el) => { lefts.current[i] = el; }} position={[-0.18, 0.06, 0]}>
                        <Part geo="box" pos={[-1.4, 0, -0.05]} args={[2.8, 0.08, 0.72]} color="#6f5845" />
                        <Part geo="box" pos={[-2.9, 0, -0.08]} args={[0.6, 0.06, 0.58]} color="#332720" />
                    </group>
                    <group ref={(el) => { rights.current[i] = el; }} position={[0.18, 0.06, 0]}>
                        <Part geo="box" pos={[1.4, 0, -0.05]} args={[2.8, 0.08, 0.72]} color="#6f5845" />
                        <Part geo="box" pos={[2.9, 0, -0.08]} args={[0.6, 0.06, 0.58]} color="#332720" />
                    </group>
                </group>
            ))}
        </>
    );
};

export const Animals = ({ sim, spottedRef }) => (
    <>
        {WILDLIFE.map((animal) => {
            const props = { animal, sim };
            return (
                <group key={animal.id}>
                    {animal.altitude === 0 && <SpotBeacon animal={animal} sim={sim} spottedRef={spottedRef} />}
                    {animal.id === 'barking_deer' && <BarkingDeer {...props} />}
                    {animal.id === 'black_bear' && <BlackBear {...props} />}
                    {animal.id === 'red_panda' && <RedPanda {...props} />}
                    {animal.id === 'himalayan_monal' && <HimalayanMonal {...props} />}
                    {animal.id === 'himalayan_langur' && <HimalayanLangur {...props} />}
                    {animal.id === 'himalayan_griffon' && <GriffonPair {...props} />}
                </group>
            );
        })}
    </>
);
