/* Engine, tyres and knocks, made from scratch in the browser. Only created once somebody drives. */
export const createSound = () => {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return null;
    const ctx = new Audio(), out = ctx.createGain();
    out.gain.value = 0;
    out.connect(ctx.destination);
    const node = (make, set, ...to) => { const n = make; Object.entries(set).forEach(([k, v]) => { if (n[k]?.setValueAtTime) n[k].value = v; else n[k] = v; }); to.forEach((t) => n.connect(t)); return n; };
    const engineGain = node(ctx.createGain(), { gain: 0.1 }, out);
    const muffler = node(ctx.createBiquadFilter(), { type: 'lowpass', frequency: 320, Q: 1.1 }, engineGain);
    const tones = [[1, 'sawtooth'], [0.5, 'square'], [2.02, 'triangle']].map(([ratio, type]) => { const o = node(ctx.createOscillator(), { type }, muffler); o.start(); return { o, ratio }; });
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const hiss = (type, frequency) => {
        const gain = node(ctx.createGain(), { gain: 0 }, out), filter = node(ctx.createBiquadFilter(), { type, frequency, Q: 0.8 }, gain);
        node(ctx.createBufferSource(), { buffer, loop: true }, filter).start();
        return gain;
    };
    const gravel = hiss('bandpass', 620), skid = hiss('bandpass', 1500), wind = hiss('lowpass', 260), thud = hiss('lowpass', 130);
    let struck = 0;
    return {
        update(s, on) {
            const t = ctx.currentTime, to = (param, value, k = 0.06) => param.setTargetAtTime(value, t, k);
            if (on && ctx.state === 'suspended') ctx.resume().catch(() => {});
            to(out.gain, on ? 0.5 : 0, 0.15);
            if (!on) return;
            const hz = 26 + s.rpm * 74;
            tones.forEach(({ o, ratio }) => to(o.frequency, hz * ratio));
            to(muffler.frequency, 210 + s.rpm * 620 + Math.abs(s.gas) * 380);
            to(engineGain.gain, 0.085 + Math.abs(s.gas) * 0.085 + s.rpm * 0.05);
            const v = Math.abs(s.speed);
            to(gravel.gain, Math.min(0.13, v * 0.009) * (1 - s.rough * 0.35));
            to(skid.gain, Math.min(0.2, Math.max(0, s.slip - 0.9) * 0.05));
            to(wind.gain, 0.05 + Math.min(0.1, v * 0.005), 0.4);
            if (s.hit > struck + 0.05) { thud.gain.cancelScheduledValues(t); thud.gain.setValueAtTime(1.6 * s.hit, t); thud.gain.setTargetAtTime(0, t + 0.03, 0.07); }
            struck = s.hit;
        },
        // iPhones only allow sound to start from a touch
        wake() { if (ctx.state !== 'running') ctx.resume().catch(() => {}); },
        close() { ctx.close().catch(() => {}); },
    };
};
