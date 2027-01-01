import * as THREE from 'three';
import { hash, noise } from './land';

/* Every texture is drawn here in code, so the page downloads no image files for the 3D world. */

const wrap = (n, size) => ((n % size) + size) % size;
/* Value noise that repeats every `size` cells, so the texture tiles without a seam */
const tiled = (x, y, size) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const at = (i, j) => hash(wrap(ix + i, size), wrap(iy + j, size));
    return (at(0, 0) * (1 - ux) + at(1, 0) * ux) * (1 - uy) + (at(0, 1) * (1 - ux) + at(1, 1) * ux) * uy;
};

/* r: soft patches, g: fine grain, b and a: slope of both, for bumps */
const grainTexture = () => {
    const S = 256, soft = new Float32Array(S * S), fine = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const u = x / S, v = y / S, i = y * S + x;
            soft[i] = tiled(u * 6, v * 6, 6) * 0.5 + tiled(u * 13, v * 13, 13) * 0.28 + tiled(u * 29, v * 29, 29) * 0.15 + tiled(u * 61, v * 61, 61) * 0.07;
            fine[i] = tiled(u * 40, v * 40, 40) * 0.5 + tiled(u * 90, v * 90, 90) * 0.5;
        }
    }
    const data = new Uint8Array(S * S * 4), high = (x, y) => { const i = wrap(y, S) * S + wrap(x, S); return soft[i] * 1.5 + fine[i] * 0.5; };
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const i = y * S + x;
            data.set([soft[i] * 255, fine[i] * 255,
                THREE.MathUtils.clamp(128 + (high(x - 1, y) - high(x + 1, y)) * 520, 0, 255),
                THREE.MathUtils.clamp(128 + (high(x, y - 1) - high(x, y + 1)) * 520, 0, 255)], i * 4);
        }
    }
    const t = new THREE.DataTexture(data, S, S);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
};

const canvas = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
};

/* One pine branch, growing upwards in the picture */
export const branchTexture = () => canvas(192, 256, (g) => {
    g.lineCap = 'round';
    const needles = (x0, y0, x1, y1, len, seed) => {
        const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 1.5), dir = Math.atan2(y1 - y0, x1 - x0);
        g.strokeStyle = '#6b5138'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
        for (let i = 0; i < n; i++) {
            const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, l = len * (1 - t * 0.45) * (0.7 + hash(i, seed) * 0.5);
            const a = dir + (i % 2 ? 1 : -1) * (0.55 + hash(i, seed + 1) * 0.5), v = 95 + hash(i, seed + 2) * 160;
            g.strokeStyle = `rgb(${v * 0.92}, ${v}, ${v * 0.74})`; g.lineWidth = 1.7;
            g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
        }
    };
    for (let i = 0; i < 9; i++) {
        const y = 226 - i * 22, reach = 82 * (1 - i / 11);
        for (const s of [-1, 1]) needles(96, y, 96 + s * reach, y - reach * (0.45 + hash(i, s + 5) * 0.4), 16, i * 7 + s);
    }
    needles(96, 254, 96, 14, 24, 99);
});

/* A clump of leaves for bushes, tea and rhododendron */
export const leafTexture = () => canvas(128, 128, (g) => {
    for (let i = 0; i < 300; i++) {
        const a = hash(i, 3) * 6.283, r = Math.sqrt(hash(i, 4)) * 54, v = 90 + hash(i, 5) * 165;
        g.save();
        g.translate(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
        g.rotate(a + hash(i, 6) * 1.4 - 0.7);
        g.fillStyle = `rgb(${v * 0.9}, ${v}, ${v * 0.75})`;
        g.beginPath(); g.ellipse(0, 0, 6.5, 2.5, 0, 0, 6.283); g.fill();
        g.restore();
    }
});

/* Soft vapour, for clouds and dust */
export const puffTexture = () => canvas(128, 128, (g) => {
    const img = g.createImageData(128, 128);
    for (let y = 0; y < 128; y++) {
        for (let x = 0; x < 128; x++) {
            const u = (x - 64) / 64, v = (y - 64) / 64, r = Math.hypot(u, v);
            const n = noise(x * 0.05 + 3, y * 0.05) * 0.55 + noise(x * 0.11, y * 0.11 + 7) * 0.3 + noise(x * 0.24, y * 0.24) * 0.15;
            const a = THREE.MathUtils.smoothstep(1 - r + (n - 0.5) * 0.75, 0.08, 0.85) * (r < 0.98 ? 1 : 0) * THREE.MathUtils.smoothstep(1 - r, 0, 0.2);
            img.data.set([255, 255, 255, a * 255], (y * 128 + x) * 4);
        }
    }
    g.putImageData(img, 0, 0);
});

/* ---- Values every material in the world shares ---- */
export const shared = { time: { value: 0 }, grain: { value: null }, haze: { value: new THREE.Color('#bccbd6') }, air: { value: new THREE.Color('#ffffff') } };
export const prepare = () => { shared.grain.value ??= grainTexture(); };
export const tick = (t) => { shared.time.value = t; };

const swap = (shader, where, from, to) => { shader[where] = shader[where].replace(from, to); };
const WORLD = `#include <project_vertex>
    vec4 w4 = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
        w4 = instanceMatrix * w4;
    #endif
    vW = (modelMatrix * w4).xyz;`;

/* Adds texture to a plain material from the grain above, by position in the world.
   body: GLSL that may change diffuseColor.rgb and set vec3 bump (in world directions). */
export const textured = (material, body, { head = '', uniforms = {}, air = 0 } = {}) => {
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { grain: shared.grain, time: shared.time, haze: shared.haze }, uniforms);
        swap(shader, 'vertexShader', '#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vUp;');
        swap(shader, 'vertexShader', '#include <project_vertex>', `${WORLD}\nvUp = normalize(mat3(modelMatrix) * objectNormal);`);
        swap(shader, 'fragmentShader', '#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vUp; uniform sampler2D grain; uniform float time; uniform vec3 haze;\n${head}`);
        swap(shader, 'fragmentShader', '#include <color_fragment>', `#include <color_fragment>\nvec3 bump = vec3(0.0);\n{ ${body} }`);
        swap(shader, 'fragmentShader', '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz);');
        // Distance turns land blue, and mist lies in the valley floor
        if (air) swap(shader, 'fragmentShader', '#include <fog_fragment>', `float far = length(vViewPosition);
            float veil = 1.0 - exp(-far * ${air.toFixed(5)});
            veil = max(veil, smoothstep(-16.0, -46.0, vW.y) * 0.75 * smoothstep(60.0, 200.0, far));
            gl_FragColor.rgb = mix(gl_FragColor.rgb, sRGBTransferOETF(vec4(haze, 1.0)).rgb, veil);`);
    };
    material.customProgramCacheKey = () => head + body + air;
    return material;
};

/* Plaster, wood and stone: weathering and a little roughness, from three sides */
export const WORN = `vec3 k = abs(vUp); k /= (k.x + k.y + k.z);
    vec4 big = texture2D(grain, vW.zy * 0.11) * k.x + texture2D(grain, vW.xz * 0.11) * k.y + texture2D(grain, vW.xy * 0.11) * k.z;
    vec4 fine = texture2D(grain, vW.zy * 0.7) * k.x + texture2D(grain, vW.xz * 0.7) * k.y + texture2D(grain, vW.xy * 0.7) * k.z;
    diffuseColor.rgb *= 0.74 + big.r * 0.34 + fine.g * 0.18;
    vec2 b = (fine.ba - 0.5) * 0.34;
    bump = vec3(b.x, 0.0, b.y) * k.y + vec3(0.0, b.y, b.x) * k.x + vec3(b.x, b.y, 0.0) * k.z;`;

/* Leaves and needles: lit as one soft mass from both sides, moving in the wind */
export const foliage = ({ map, sway = 0.1, glow = 0 }) => {
    const m = new THREE.MeshLambertMaterial({ ...(map && { map, alphaTest: 0.42 }), side: THREE.DoubleSide, vertexColors: true });
    m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { time: shared.time });
        swap(shader, 'vertexShader', '#include <common>', '#include <common>\nuniform float time;');
        swap(shader, 'vertexShader', '#include <begin_vertex>', `#include <begin_vertex>
            #ifdef USE_INSTANCING
                vec2 at = instanceMatrix[3].xz;
                float bend = position.y * position.y * ${(sway * 0.1).toFixed(5)};
                transformed.x += bend * (sin(time * 1.3 + at.x * 0.21 + at.y * 0.13) + 0.4 * sin(time * 3.1 + at.x + position.x * 2.0));
                transformed.z += bend * 0.6 * sin(time * 1.1 + at.y * 0.24 + position.z);
            #endif`);
        swap(shader, 'fragmentShader', '#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
        // Anything right in front of the lens dissolves, so the driver always sees the road
        swap(shader, 'fragmentShader', '#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
            if (length(vViewPosition) < 2.5 + 3.5 * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;`);
        if (glow) swap(shader, 'fragmentShader', '#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * ${glow.toFixed(3)} * (hemisphereLights[0].skyColor + directionalLights[0].color * 0.16);\n#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => `leaf${sway}${glow}`;
    return m;
};
