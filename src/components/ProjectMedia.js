import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Hls from 'hls.js';
import '../styles/components/ProjectMedia.css';

// Shows any number of images, gifs and videos for a project in a fixed-size
// frame: one item at a time, a thumbnail strip when there is more than one,
// and a full-size viewer on click. Only the current item is loaded.
//
// Each item: { src, poster?, caption? }
//   src     image/gif, .mp4/.webm, or .m3u8 stream
//   poster  small still for the thumbnail and loading state (worth adding for
//           gifs and videos, so the strip doesn't download the full file)

const typeOf = (src) => {
  const path = src.split('?')[0];
  if (/\.m3u8$/i.test(path)) return 'stream';
  return /\.(mp4|webm)$/i.test(path) ? 'video' : 'image';
};

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Attach an .m3u8 stream to a video element; returns a cleanup function.
function attachStream(video, src) {
  if (Hls.isSupported()) {
    const hls = new Hls();
    hls.loadSource(src);
    hls.attachMedia(video);
    return () => hls.destroy();
  }
  video.src = src; // Safari plays HLS natively
  return () => {
    video.removeAttribute('src');
    video.load();
  };
}

// Muted looping clip that only plays while it is on screen.
function PreviewVideo({ item, label, paused, onError }) {
  const ref = useRef(null);

  useEffect(() => {
    const video = ref.current;
    if (paused) {
      video.pause();
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) video.play().catch(() => {});
      else video.pause();
    }, { threshold: 0.25 });
    observer.observe(video);
    return () => observer.disconnect();
  }, [paused]);

  return (
    <video
      ref={ref}
      src={item.src}
      poster={item.poster}
      aria-label={label}
      muted
      loop
      playsInline
      preload="metadata"
      onError={onError}
    />
  );
}

// Full-size video with sound and controls.
function ViewerVideo({ item, label }) {
  const ref = useRef(null);

  useEffect(() => {
    const video = ref.current;
    const detach = typeOf(item.src) === 'stream' ? attachStream(video, item.src) : undefined;
    video.play().catch(() => {});
    return detach;
  }, [item.src]);

  return (
    <video
      ref={ref}
      src={typeOf(item.src) === 'video' ? item.src : undefined}
      poster={item.poster}
      aria-label={label}
      controls
      playsInline
    />
  );
}

function Thumbnails({ items, index, onSelect, labelFor }) {
  const activeRef = useRef(null);

  // Keep the current thumbnail in view without scrolling the page.
  useEffect(() => {
    const button = activeRef.current;
    const strip = button?.parentElement;
    if (!strip) return;
    strip.scrollTo({
      left: button.offsetLeft - (strip.clientWidth - button.offsetWidth) / 2,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, [index]);

  return (
    <div className="project-media__thumbs">
      {items.map((item, i) => {
        const isVideo = typeOf(item.src) !== 'image';
        return (
          <button
            key={item.src}
            ref={i === index ? activeRef : null}
            type="button"
            className={`project-media__thumb ${i === index ? 'is-active' : ''}`}
            onClick={() => onSelect(i)}
            aria-label={`Show ${labelFor(item, i)}`}
            aria-current={i === index}
          >
            {item.poster || !isVideo ? (
              <img src={item.poster || item.src} alt="" loading="lazy" />
            ) : typeOf(item.src) === 'video' ? (
              <video src={`${item.src}#t=0.5`} muted playsInline preload="metadata" tabIndex={-1} />
            ) : null}
            {isVideo && <span className="project-media__thumb-icon" aria-hidden="true">&#9654;</span>}
          </button>
        );
      })}
    </div>
  );
}

function Arrows({ onStep }) {
  return (
    <>
      <button type="button" className="project-media__arrow project-media__arrow--prev" onClick={() => onStep(-1)} aria-label="Previous">
        &#8249;
      </button>
      <button type="button" className="project-media__arrow project-media__arrow--next" onClick={() => onStep(1)} aria-label="Next">
        &#8250;
      </button>
    </>
  );
}

function Viewer({ items, index, projectName, labelFor, onSelect, onStep, onClose }) {
  const dialogRef = useRef(null);
  const item = items[index];
  const label = labelFor(item, index);

  useEffect(() => {
    const dialog = dialogRef.current;
    const root = document.documentElement;
    const previous = root.style.overflowY;
    dialog.showModal();
    root.style.overflowY = 'hidden';
    return () => {
      root.style.overflowY = previous;
      dialog.close();
    };
  }, []);

  const handleKeyDown = (e) => {
    // The space background also listens for Escape (it flies home).
    e.stopPropagation();
    // Arrow keys seek when a video has focus.
    if (items.length < 2 || e.target.tagName === 'VIDEO') return;
    if (e.key === 'ArrowLeft') onStep(-1);
    if (e.key === 'ArrowRight') onStep(1);
  };

  // Rendered on body: the sections use filters and transforms.
  return createPortal(
    <dialog
      ref={dialogRef}
      className="project-viewer"
      aria-label={`${projectName} media`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="project-viewer__bar">
        <span className="project-viewer__title">
          {projectName}{item.caption && ` — ${item.caption}`}
        </span>
        {items.length > 1 && <span className="project-viewer__count">{index + 1} / {items.length}</span>}
        <button type="button" className="project-viewer__close" onClick={onClose} aria-label="Close">&#10005;</button>
      </div>
      <div className="project-viewer__stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {typeOf(item.src) === 'image'
          ? <img key={item.src} src={item.src} alt={label} />
          : <ViewerVideo key={item.src} item={item} label={label} />}
        {items.length > 1 && <Arrows onStep={onStep} />}
      </div>
      {items.length > 1 && (
        <Thumbnails items={items} index={index} onSelect={onSelect} labelFor={labelFor} />
      )}
    </dialog>,
    document.body
  );
}

function ProjectMedia({ media, projectName }) {
  const [current, setCurrent] = useState(0);
  const [failed, setFailed] = useState([]);
  const [paused, setPaused] = useState(prefersReducedMotion);
  const [viewing, setViewing] = useState(false);
  const touchStart = useRef(null);
  const swiped = useRef(false);

  const items = (media || []).filter((m) => !failed.includes(m.src));
  if (items.length === 0) return null;

  const index = Math.min(current, items.length - 1);
  const item = items[index];
  const type = typeOf(item.src);
  const many = items.length > 1;

  const labelFor = (m, i) => `${projectName}: ${m.caption || `preview ${i + 1}`}`;
  const step = (delta) => setCurrent((index + delta + items.length) % items.length);
  const handleError = () => setFailed((prev) => [...prev, item.src]);

  const handleTouchStart = (e) => {
    swiped.current = false;
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const handleTouchEnd = (e) => {
    if (!many || !touchStart.current) return;
    const dx = e.changedTouches[0].clientX - touchStart.current.x;
    const dy = e.changedTouches[0].clientY - touchStart.current.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped.current = true;
      step(dx < 0 ? 1 : -1);
    }
  };

  return (
    <div className="project-media">
      <div className="project-media__stage" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
        <button
          key={item.src}
          type="button"
          className="project-media__open"
          style={item.poster ? { backgroundImage: `url("${item.poster}")` } : undefined}
          onClick={() => {
            if (!swiped.current) setViewing(true);
            swiped.current = false;
          }}
          aria-label={`Open ${labelFor(item, index)}`}
        >
          {type === 'image' && (
            <img src={item.src} alt={labelFor(item, index)} loading="lazy" onError={handleError} />
          )}
          {type === 'video' && (
            <PreviewVideo item={item} label={labelFor(item, index)} paused={paused || viewing} onError={handleError} />
          )}
          {type === 'stream' && <span className="project-media__play">&#9654; Watch Trailer</span>}
        </button>
        {type === 'video' && (
          <button
            type="button"
            className="project-media__pause"
            onClick={() => setPaused(!paused)}
            aria-label={paused ? 'Play preview' : 'Pause preview'}
          >
            {paused ? '▶' : '❚❚'}
          </button>
        )}
        {many && <Arrows onStep={step} />}
      </div>
      {many && (
        <>
          <div className="project-media__info">
            <span>{item.caption}</span>
            <span>{index + 1} / {items.length}</span>
          </div>
          <Thumbnails items={items} index={index} onSelect={setCurrent} labelFor={labelFor} />
        </>
      )}
      {viewing && (
        <Viewer
          items={items}
          index={index}
          projectName={projectName}
          labelFor={labelFor}
          onSelect={setCurrent}
          onStep={step}
          onClose={() => setViewing(false)}
        />
      )}
    </div>
  );
}

export default ProjectMedia;
