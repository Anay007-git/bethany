import { useEffect } from 'react';

/* Elements marked data-reveal swing up into place the first time they scroll into view.
   They are only hidden once this hook runs, so content is never lost if scripts fail. */
export const useReveal = () => {
    useEffect(() => {
        if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const items = document.querySelectorAll('[data-reveal]');
        const observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                entry.target.dataset.shown = 'yes';
                observer.unobserve(entry.target);
            });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
        items.forEach((el) => {
            el.dataset.shown = 'no';
            observer.observe(el);
        });
        return () => {
            observer.disconnect();
            items.forEach((el) => { delete el.dataset.shown; });
        };
    }, []);
};
