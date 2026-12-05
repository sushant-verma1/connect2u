import { Link } from "react-router-dom";
import { motion } from "motion/react";

export function HomePage() {
  return (
    <main className="demo-shell home-shell">
      <div className="brand">
        <span className="brand-mark">↗</span> Connect2U{" "}
        <span className="brand-tag">ROUTING LAB</span>
      </div>
      <motion.section
        className="hero"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55 }}
      >
        <div className="eyebrow">
          <span className="live-dot" /> INTERACTIVE SIMULATION
        </div>
        <h1>
          One code.
          <br />
          <span>A smarter route.</span>
        </h1>
        <p>
          See how Connect2U chooses a delivery channel and finds the next best path when you need
          it.
        </p>
        <Link className="primary-button hero-button" to="/demo/routing">
          Explore the demo <span>↗</span>
        </Link>
        <div className="hero-note">
          NO REAL MESSAGES <span>·</span> NO PHONE NUMBER REQUIRED
        </div>
      </motion.section>
      <div className="home-footer">
        <span>CONNECT2U / PORTFOLIO DEMO</span>
        <span>BUILT FOR BETTER CONNECTIONS ↗</span>
      </div>
    </main>
  );
}
