import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './ui/Icon';
import '../site.css';

/* items: [{ src, title?, type?: 'image' | 'video' }]. Render it only while open. */
const ImageLightbox = ({ items, initialIndex = 0, title = 'Gallery', onClose }) => {
    const [index, setIndex] = useState(initialIndex);
    const dialogRef = useRef(null);
    const item = items[index];
    const step = useCallback((d) => setIndex((i) => (i + d + items.length) % items.length), [items.length]);

    useEffect(() => {
        const dialog = dialogRef.current;
        dialog.showModal(); // native dialog: traps focus and closes on Escape
        const { overflow } = document.body.style;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = overflow;
            dialog.close();
        };
    }, []);

    return createPortal(
        <dialog
            ref={dialogRef}
            className="lightbox"
            aria-label={title}
            onCancel={(e) => { e.preventDefault(); onClose(); }}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
            onKeyDown={(e) => {
                if (e.target.tagName === 'VIDEO') return;
                if (e.key === 'ArrowRight') step(1);
                if (e.key === 'ArrowLeft') step(-1);
            }}
        >
            <div className="lightbox-bar">
                <span>{item.title || title}</span>
                <span className="lightbox-count">{index + 1} of {items.length}</span>
                <button type="button" className="round-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
            </div>
            <div className="lightbox-stage">
                {item.type === 'video'
                    ? <video key={item.src} src={item.src} controls autoPlay playsInline />
                    : <img key={item.src} src={item.src} alt={item.title || `${title} ${index + 1}`} />}
            </div>
            {items.length > 1 && (
                <>
                    <button type="button" className="round-btn lightbox-prev" onClick={() => step(-1)} aria-label="Previous"><Icon name="left" /></button>
                    <button type="button" className="round-btn lightbox-next" onClick={() => step(1)} aria-label="Next"><Icon name="right" /></button>
                </>
            )}
        </dialog>,
        document.body
    );
};

export default ImageLightbox;
