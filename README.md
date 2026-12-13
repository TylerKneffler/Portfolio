# Tyler Kneffler - Portfolio

A modern React-based portfolio showcasing full-stack development projects and interactive experiences.

## 🌟 Features

- **Interactive 2D Galaxy Engine**: Custom-built Canvas-based galaxy visualization system
- **Responsive Design**: Optimized for all device sizes
- **Modern Tech Stack**: React, Three.js, and modern web technologies
- **Performance Optimized**: Fast loading and smooth animations

## 🚀 Live Demo

Visit the portfolio at: [https://tylerkneffler.github.io/Portfolio](https://tylerkneffler.github.io/Portfolio)

## 🛠️ Tech Stack

- **Frontend**: React 19+, React Router
- **Graphics**: Three.js, HTML5 Canvas
- **Styling**: CSS3, Responsive Design
- **Deployment**: GitHub Pages with GitHub Actions
- **Build Tools**: Create React App, npm

## 📦 Installation & Development

```bash
# Clone the repository 
git clone https://github.com/TylerKneffler/Portfolio.git

# Navigate to project directory
cd Portfolio

# Install dependencies
npm install

# Start development server
npm start
```

## 🚀 Deployment

This portfolio is automatically deployed to GitHub Pages using GitHub Actions. Any push to the `main` branch will trigger a new deployment.

# Build
npm run build

# Deploy
npm run deploy

## 📱 Contact

- **GitHub**: [TylerKneffler](https://github.com/TylerKneffler)
- **Portfolio**: [tylerkneffler.github.io/Portfolio](https://tylerkneffler.github.io/Portfolio)

---

Built with ❤️ by Tyler Kneffler
## Space background

The pixel-art background (`src/components/Space/`) is a small map of real space that the camera flies through: 41,488 real stars (to magnitude 8, with distances), the planets at today's positions, and the nebulae and galaxies in `catalog.js` at their measured positions and sizes. Planet sizes are exaggerated and galaxy/nebula shapes are generated models, not images.

- Drag to look around, click an object to travel to it, Esc returns to Earth. The star button in the header travels to a random place; the eye button hides the page content, which also shows the caption and, on touch screens, enables steering the sky.
- Star data: [HYG Database v4.1](https://github.com/astronexus/HYG-Database) by David Nash, licensed CC BY-SA 4.0.
- To rebuild `public/assets/space/stars.bin` and `namedStars.json`, download `hygdata_v41.csv` and run `node scripts/build-stars.mjs <path-to-csv> [magnitudeLimit]`.
- Append `?place=<id>` to the URL to open at a specific place (ids are in `catalog.js`; named stars are `star:<Name>`).
