import { useRef } from 'react';

/* Pointer-driven 3D tilt with a light reflection. Writes CSS variables directly, so moving the
   mouse never re-renders React. Touch and reduced-motion users get a flat card (see site.css). */
const TiltCard = ({ children, className = '', style, max = 7, disabled = false, ...rest }) => {
    const ref = useRef(null);

    const move = (e) => {
        if (disabled || e.pointerType !== 'mouse') return;
        const el = ref.current;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        el.style.setProperty('--ry', `${(x - 0.5) * 2 * max}deg`);
        el.style.setProperty('--rx', `${(0.5 - y) * 2 * max}deg`);
        el.style.setProperty('--gx', `${x * 100}%`);
        el.style.setProperty('--gy', `${y * 100}%`);
    };
    const leave = () => {
        ref.current.style.setProperty('--rx', '0deg');
        ref.current.style.setProperty('--ry', '0deg');
    };

    return (
        <div ref={ref} className={`tilt ${className}`} style={style} onPointerMove={move} onPointerLeave={leave} {...rest}>
            {children}
        </div>
    );
};

export default TiltCard;
