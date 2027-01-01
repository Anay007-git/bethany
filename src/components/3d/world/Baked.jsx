import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { textured, WORN } from './textures';

/* Merges every mesh marked userData.still into one painted mesh, so a building made of
   a hundred boxes is drawn once instead of a hundred times. */
const Baked = ({ children, roughness = 0.9, metalness = 0, worn = true }) => {
    const root = useRef();
    useLayoutEffect(() => {
        const group = root.current, parts = [];
        group.updateWorldMatrix(true, true);
        const inverse = group.matrixWorld.clone().invert(), m = new THREE.Matrix4();
        group.traverse((mesh) => {
            if (!mesh.isMesh || !mesh.userData.still) return;
            const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
            g.applyMatrix4(m.multiplyMatrices(inverse, mesh.matrixWorld));
            parts.push({ g, colour: mesh.material.color });
            mesh.visible = false;
        });
        const total = parts.reduce((n, p) => n + p.g.attributes.position.count, 0);
        const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), color = new Float32Array(total * 3);
        let at = 0;
        parts.forEach(({ g, colour }) => {
            position.set(g.attributes.position.array, at * 3);
            normal.set(g.attributes.normal.array, at * 3);
            for (let i = 0; i < g.attributes.position.count; i++) colour.toArray(color, (at + i) * 3);
            at += g.attributes.position.count;
            g.dispose();
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
        const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
        const baked = new THREE.Mesh(geometry, worn ? textured(material, WORN) : material);
        baked.castShadow = true;
        baked.receiveShadow = true;
        group.add(baked);
        return () => {
            group.remove(baked);
            geometry.dispose();
            material.dispose();
            group.traverse((mesh) => { if (mesh.userData.still) mesh.visible = true; });
        };
    }, [roughness, metalness, worn]);
    return <group ref={root}>{children}</group>;
};

export default Baked;
