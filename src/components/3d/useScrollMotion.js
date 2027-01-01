import { useEffect } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);

/* Scroll-linked motion for the sections under the hero: headings rise line by line,
   and photographs drift at their own depth. Skipped for people who ask for less motion. */
export const useScrollMotion = () => {
    useEffect(() => {
        const media = gsap.matchMedia();
        media.add('(prefers-reduced-motion: no-preference)', () => {
            let live = true;
            const splits = [];
            // Lines can only be measured once the real font is in
            document.fonts.ready.then(() => {
                if (!live) return;
                gsap.utils.toArray('main section:not(#home) h2').forEach((heading) => {
                    splits.push(SplitText.create(heading, {
                        type: 'lines', mask: 'lines', autoSplit: true,
                        onSplit: (self) => gsap.from(self.lines, {
                            yPercent: 105, duration: 1.1, stagger: 0.12, ease: 'power4.out',
                            scrollTrigger: { trigger: heading, start: 'top 88%', once: true },
                        }),
                    }));
                });
            });
            const drift = (target, from, to, trigger = target) => document.querySelector(target) && gsap.fromTo(target, from, {
                ...to, ease: 'none', scrollTrigger: { trigger, start: 'top bottom', end: 'bottom top', scrub: 0.8 },
            });
            drift('.about-photo', { yPercent: -3, scale: 1.04 }, { yPercent: 4, scale: 1 }, '.about3d');
            drift('.about-film', { y: 60 }, { y: -50 }, '.about3d');
            drift('.about-altitude', { y: -40 }, { y: 70 }, '.about3d');
            drift('.coverflow', { rotateX: 10 }, { rotateX: -8 }, '.gallery3d');

            // Rooms and photos load late and change the page's height. true waits for any scroll to finish,
            // otherwise measuring would cut short the glide to a section.
            let timer;
            const sizes = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(() => ScrollTrigger.refresh(true), 200); });
            sizes.observe(document.querySelector('main'));
            return () => {
                live = false;
                clearTimeout(timer);
                sizes.disconnect();
                splits.forEach((s) => s.revert());
            };
        });
        return () => media.revert();
    }, []);
};
