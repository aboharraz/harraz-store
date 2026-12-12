import { useCallback, useRef, useState } from "react";
import { Modal } from "./Modal.jsx";
import "./ImageGallery.css";
// Gallery + zoom (Spec 6.6, built in 1b as a UI primitive): thumbnails, swipe,
// keyboard arrows (direction-aware), desktop hover zoom lens effect via
// transform-origin, and a full zoom viewer (buttons + wheel + touch pinch is
// native in the viewer via large scrollable image). Images come from props —
// SKU image mapping is a Phase 1c/1d concern, not this component's.
export function ImageGallery({ images, labels }) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const touchX = useRef(null);
  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const go = useCallback((dir) => {
    setDirection(dir);
    setIndex((i) => (i + dir + images.length) % images.length);
    setZoomed(false);
  }, [images.length]);
  const onKeyDown = (e) => {
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const backward = rtl ? "ArrowRight" : "ArrowLeft";
    if (e.key === forward) { e.preventDefault(); go(1); }
    if (e.key === backward) { e.preventDefault(); go(-1); }
  };
  const current = images[index];
  return (
    <div className="gallery">
      <div className="gallery-main" tabIndex={0} role="group" aria-label={labels.mainLabel} onKeyDown={onKeyDown}
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          if (Math.abs(dx) > 42) go((dx < 0) !== rtl ? 1 : -1);
          touchX.current = null;
        }}>
        <button type="button" className="gallery-image-btn" onClick={() => setViewerOpen(true)} aria-label={labels.openViewer}>
          {images.map((img, i) => (
          <img key={img.src + i} src={img.src} alt={i === index ? img.alt : ""} aria-hidden={i !== index}
            className={`gallery-img${i === index ? " active" : ""}${zoomed && i === index ? " zoomed" : ""}`}
            style={{ "--gallery-dir": direction }}
            onMouseMove={(e) => {
              if (!zoomed) return;
              const r = e.currentTarget.getBoundingClientRect();
              e.currentTarget.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
            }} />
          ))}
        </button>
        <button type="button" className="gallery-zoom-toggle" aria-pressed={zoomed} onClick={() => setZoomed((z) => !z)}>{zoomed ? labels.zoomOut : labels.zoomIn}</button>
        <span className="gallery-counter ltr-isolate" aria-hidden="true">{index + 1} / {images.length}</span>
      </div>
      <div className="gallery-thumbs" role="tablist" aria-label={labels.thumbsLabel}>
        {images.map((img, i) => (
          <button key={img.src + i} type="button" role="tab" aria-selected={i === index} aria-label={`${labels.viewImage} ${i + 1}`}
            className={`gallery-thumb${i === index ? " active" : ""}`} onClick={() => { setDirection(i >= index ? 1 : -1); setIndex(i); setZoomed(false); }}>
            <img src={img.src} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      <Modal open={viewerOpen} onClose={() => setViewerOpen(false)} title={labels.viewerTitle} closeLabel={labels.close}>
        <div className="zoom-viewer">
          <img src={current.src} alt={current.alt} />
          <div className="zoom-viewer-nav">
            <button type="button" className="qty-like-btn" onClick={() => go(-1)} aria-label={labels.previous}>‹</button>
            <span className="ltr-isolate">{index + 1} / {images.length}</span>
            <button type="button" className="qty-like-btn" onClick={() => go(1)} aria-label={labels.next}>›</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
