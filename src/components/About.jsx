import { useEffect, useRef, useState } from 'react';
import TiltCard from './3d/TiltCard';
import Icon from './ui/Icon';

const highlights = [
    { icon: 'mountain', title: 'Mountain views', text: 'Direct line of sight to the snow peaks.' },
    { icon: 'cup', title: 'Home cooking', text: 'Custom home-cooked meals every day.' },
    { icon: 'tree', title: 'Pine trails', text: 'Quiet hill walks from our doorstep.' },
    { icon: 'wifi', title: 'Fast Wi-Fi', text: 'Reliable enough for a workation.' },
];

const About = () => {
    const videoRef = useRef(null);
    const [playing, setPlaying] = useState(false);

    // The film is 20 MB, so it is only fetched once the visitor actually reaches it.
    useEffect(() => {
        const video = videoRef.current;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) video.play().catch(() => {});
            else video.pause();
        }, { threshold: 0.3 });
        observer.observe(video);
        return () => observer.disconnect();
    }, []);

    const toggle = () => {
        const video = videoRef.current;
        if (video.paused) video.play().catch(() => {});
        else video.pause();
    };

    return (
        <section id="about" className="about3d">
            <div className="container about-grid">
                <div data-reveal>
                    <h2>A family home on the quiet side of the hill</h2>
                    <p>
                        Bethany sits in the historic grounds of Dr. Graham's Homes, 1,250 metres up in the pine ridges
                        of Kalimpong and well away from the crowded tourist routes.
                    </p>
                    <p>
                        Mr. Wangchuck and his family host every guest themselves, from freshly prepared local
                        cooking to morning tea overlooking the misty hills.
                    </p>

                    <ul className="about-list">
                        {highlights.map((h) => (
                            <li key={h.title}>
                                <span className="icon-well"><Icon name={h.icon} size={22} /></span>
                                <div><strong>{h.title}</strong><span>{h.text}</span></div>
                            </li>
                        ))}
                    </ul>

                    <a
                        href="#rooms"
                        className="btn-primary"
                        onClick={(e) => {
                            e.preventDefault();
                            document.getElementById('rooms')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                    >
                        See the suites <Icon name="arrow" />
                    </a>
                </div>

                <TiltCard className="about-stack" max={8} data-reveal>
                    <img className="about-photo" src="/about.jpg" alt="Bethany Homestay, with paragliders in the sky above its red roof" loading="lazy" />
                    <div className="about-film">
                        <video ref={videoRef} src="/hero-video.mp4" poster="/hero.jpg" loop muted playsInline preload="none"
                            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
                        <button type="button" className="round-btn" onClick={toggle} aria-label={playing ? 'Pause film' : 'Play film'}>
                            <Icon name={playing ? 'pause' : 'play'} />
                        </button>
                    </div>
                    <div className="about-altitude">
                        <strong>1,250 m</strong>
                        <span>above sea level</span>
                    </div>
                </TiltCard>
            </div>
        </section>
    );
};

export default About;
