import { useRef, useState } from 'react';
import ImageLightbox from './ImageLightbox';
import Icon from './ui/Icon';

const mediaCollection = [
    { type: 'image', src: '/gallery1.jpg', title: 'The homestay from the lane', category: 'property' },
    { type: 'image', src: '/hero.jpg', title: 'Storm light over Kalimpong', category: 'views' },
    { type: 'image', src: '/explore-nature/WhatsApp Image 2026-01-13 at 10.45.40 PM (1).jpeg', title: 'Pine Hills Morning', category: 'views' },
    { type: 'video', src: '/explore-nature/WhatsApp Video 2026-01-13 at 10.42.52 PM.mp4', title: 'Terrace Walkthrough', category: 'videos' },
    { type: 'image', src: '/explore-nature/WhatsApp Image 2026-01-13 at 10.45.39 PM.jpeg', title: 'Verandah Overlook', category: 'property' },
    { type: 'image', src: '/about.jpg', title: 'Paragliders above the roof', category: 'property' },
    { type: 'video', src: '/explore-nature/WhatsApp Video 2026-01-14 at 12.47.47 AM.mp4', title: 'Garden Vista', category: 'videos' },
    { type: 'image', src: '/explore-nature/WhatsApp Image 2026-01-13 at 10.45.40 PM.jpeg', title: 'Cozy Homestay Interiors', category: 'property' },
    { type: 'image', src: '/explore-nature/WhatsApp Image 2026-01-13 at 10.45.41 PM.jpeg', title: 'Himalayan Ridge Line', category: 'views' },
    { type: 'video', src: '/explore-nature/WhatsApp Video 2026-01-14 at 12.46.51 AM.mp4', title: 'Hill Station Breeze', category: 'videos' },
    { type: 'image', src: '/explore-nature/WhatsApp Image 2026-01-13 at 10.45.42 PM (1).jpeg', title: 'Lush Surroundings', category: 'property' },
    { type: 'image', src: '/explore-nature/WhatsApp Image 2026-01-13 at 10.45.42 PM.jpeg', title: 'Quiet Corner', category: 'property' },
    { type: 'video', src: '/explore-nature/WhatsApp Video 2026-01-14 at 12.47.24 AM.mp4', title: 'Homestay Grounds', category: 'videos' }
];

const FILTERS = [
    { id: 'all', label: 'Everything' },
    { id: 'views', label: 'Mountain views' },
    { id: 'property', label: 'House and rooms' },
    { id: 'videos', label: 'Videos' }
];

const Gallery = () => {
    const [filter, setFilter] = useState('all');
    const [active, setActive] = useState(0);
    const [lightboxIndex, setLightboxIndex] = useState(null);
    const drag = useRef({ x: 0, moved: false });

    const items = mediaCollection.filter((i) => filter === 'all' || i.category === filter);
    const step = (d) => setActive((a) => (a + d + items.length) % items.length);

    // Shortest way round the ring, so the last photo sits just left of the first
    const offsetOf = (i) => {
        let d = i - active;
        if (d > items.length / 2) d -= items.length;
        if (d < -items.length / 2) d += items.length;
        return d;
    };

    return (
        <section id="gallery" className="gallery3d">
            <div className="container">
                <div className="section-header on-dark" data-reveal>
                    <h2>The place, as it is</h2>
                    <p>Our own photographs and unedited videos of the house, the garden and the hills around it.</p>
                </div>

                <div className="chip-row">
                    {FILTERS.map((f) => (
                        <button
                            key={f.id}
                            type="button"
                            className={`chip on-dark ${filter === f.id ? 'active' : ''}`}
                            aria-pressed={filter === f.id}
                            onClick={() => { setFilter(f.id); setActive(0); }}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>
            </div>

            <div
                className="coverflow"
                role="group"
                aria-label="Photo carousel"
                onKeyDown={(e) => {
                    if (e.key === 'ArrowRight') step(1);
                    if (e.key === 'ArrowLeft') step(-1);
                }}
                onPointerDown={(e) => { drag.current = { x: e.clientX, moved: false }; }}
                onPointerUp={(e) => {
                    const dx = e.clientX - drag.current.x;
                    if (Math.abs(dx) > 45) {
                        drag.current.moved = true;
                        step(dx < 0 ? 1 : -1);
                    }
                }}
            >
                {items.map((item, i) => {
                    const d = offsetOf(i);
                    const near = Math.abs(d) <= 3;
                    return (
                        <button
                            key={item.src}
                            type="button"
                            className={`cover ${d === 0 ? 'current' : ''}`}
                            style={{ '--d': d, '--abs': Math.abs(d), '--side': Math.sign(d), zIndex: 20 - Math.abs(d), visibility: near ? 'visible' : 'hidden' }}
                            tabIndex={d === 0 ? 0 : -1}
                            aria-label={d === 0 ? `Open ${item.title}` : `Show ${item.title}`}
                            onClick={() => {
                                if (drag.current.moved) { drag.current.moved = false; return; }
                                if (d === 0) setLightboxIndex(i); else setActive(i);
                            }}
                        >
                            {near && (item.type === 'video'
                                ? <video src={`${item.src}#t=0.5`} muted playsInline preload="metadata" />
                                : <img src={item.src} alt="" draggable="false" loading="lazy" />)}
                            {item.type === 'video' && <span className="cover-play"><Icon name="play" size={26} /></span>}
                        </button>
                    );
                })}
            </div>

            <div className="coverflow-bar">
                <button type="button" className="round-btn" onClick={() => step(-1)} aria-label="Previous photo"><Icon name="left" /></button>
                <p aria-live="polite">{items[active].title}</p>
                <button type="button" className="round-btn" onClick={() => step(1)} aria-label="Next photo"><Icon name="right" /></button>
            </div>

            {lightboxIndex !== null && (
                <ImageLightbox items={items} initialIndex={lightboxIndex} onClose={() => setLightboxIndex(null)} />
            )}
        </section>
    );
};

export default Gallery;
