import React, { createContext, useContext, useState } from 'react';
import { GALAXY_IDS, TOUR_IDS } from '../components/Space/catalog';

const GalaxyContext = createContext();

export const useGalaxyContext = () => {
  const context = useContext(GalaxyContext);
  if (!context) {
    throw new Error('useGalaxyContext must be used within a GalaxyProvider');
  }
  return context;
};

// A random stop on the tour: galaxies, nebulae, planets, famous stars
const pickPlace = (exclude) => {
  const options = TOUR_IDS.filter((id) => id !== exclude);
  return options[Math.floor(Math.random() * options.length)];
};

export const GalaxyProvider = ({ children }) => {
  // Featured galaxy for the space background (ids from Space/catalog.js)
  const galaxyTypes = GALAXY_IDS;

  // Where the space background's camera is headed (ids from Space/catalog.js).
  // ?place=<id> in the URL pins the starting point (handy for sharing a view);
  // ?galaxy=<id> still works.
  const [selectedGalaxies, setSelectedGalaxies] = useState(() => {
    let requested = null;
    try {
      const params = new URLSearchParams(window.location.search);
      requested = params.get('place') || params.get('galaxy');
    } catch (e) {
      // ignore
    }
    const known = requested && (TOUR_IDS.includes(requested) || requested === 'earth' || requested.startsWith('star:'));
    return { main: known ? requested : pickPlace() };
  });

  // Hides the page content so the sky can be explored unobstructed
  // (?explore=1 starts that way)
  const [contentHidden, setContentHidden] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('explore') === '1';
    } catch (e) {
      return false;
    }
  });
  const toggleContentHidden = () => setContentHidden((hidden) => !hidden);

  // Active section for navigation highlighting
  const [activeSection, setActiveSection] = useState('hero');

  // Travel to a different random place each time
  const generateNewGalaxies = () => {
    setSelectedGalaxies((current) => ({ main: pickPlace(current.main) }));
  };

  const value = {
    selectedGalaxies,
    generateNewGalaxies,
    galaxyTypes,
    contentHidden,
    toggleContentHidden,
    activeSection,
    setActiveSection
  };

  return (
    <GalaxyContext.Provider value={value}>
      {children}
    </GalaxyContext.Provider>
  );
};
