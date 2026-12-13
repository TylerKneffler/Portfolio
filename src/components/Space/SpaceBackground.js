import React, { useEffect, useRef, useState } from 'react';
import SpaceScene from './SpaceScene';
import './SpaceBackground.css';

// Fixed, full-viewport pixel-art map of real space. `galaxyId` is the id of
// any place in the catalogue (galaxy, nebula, planet, "star:<Name>"; see
// catalog.js); changing it flies the camera there.
// `explore` is true while the page content is hidden: only then is the caption
// shown and touch input (phones, tablets) allowed to steer the camera.
const SpaceBackground = ({ galaxyId, interactive = true, showCaption = true, brightness = 1, explore = false }) => {
  const canvasRef = useRef(null);
  const sceneRef = useRef(null);
  const [info, setInfo] = useState(null);
  const [hover, setHover] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let scene;
    try {
      scene = new SpaceScene(canvasRef.current, {
        onInfo: setInfo, onHover: setHover,
        interactive,
        brightness,
        starsUrl: `${process.env.PUBLIC_URL || ''}/assets/space/stars.bin`,
      });
    } catch (err) {
      // No WebGL: leave the plain black page background.
      console.warn('Space background unavailable', err);
      setFailed(true);
      return undefined;
    }
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [interactive, brightness]);

  useEffect(() => {
    if (sceneRef.current) sceneRef.current.goTo(galaxyId);
  }, [galaxyId, interactive, brightness]);

  useEffect(() => {
    if (sceneRef.current) sceneRef.current.setExplore(explore);
  }, [explore, interactive, brightness]);

  if (failed) return null;

  return (
    <div className="space-background" aria-hidden="true">
      <canvas ref={canvasRef} className="space-background__canvas" />
      {showCaption && explore && info && (
        <div className={`space-background__caption${info.home ? '' : ' is-focused'}`}>
          <div className="space-background__title">{info.title}</div>
          <div className="space-background__subtitle">{info.subtitle}</div>
          {interactive && hover && <div className="space-background__target">&#9656; click to travel to {hover}</div>}
          {interactive && (
            <div className="space-background__hint">
              {info.home ? 'drag to look around · click an object to travel there, or empty sky to fly that way' : 'drag to look around · click an object to travel there, or empty sky to fly that way · Esc returns to Earth'}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SpaceBackground;
