// CrewPay motion system — vanilla, no libraries.
// CSS keyframes do the visual work (hero sequence runs even without JS);
// this module adds count-ups, gentle replay, particles and scroll reveals.
// Everything here is progressive enhancement: no-JS = fully visible page.

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const dashCard = document.querySelector("#dash-card");

/* ---------- Count-up numbers (illustrative hero dashboard only) ---------- */

let countTimers = [];

function formatCount(el, value) {
  const prefix = el.dataset.prefix ?? "";
  const suffix = el.dataset.suffix ?? "";
  el.textContent = `${prefix}${Math.round(value).toLocaleString("en-US")}${suffix}`;
}

function runCountUps() {
  countTimers.forEach(clearTimeout);
  countTimers = [];
  const counters = document.querySelectorAll("[data-count]");
  if (reducedMotion.matches) {
    counters.forEach((el) => formatCount(el, Number(el.dataset.count)));
    return;
  }
  counters.forEach((el) => {
    const target = Number(el.dataset.count);
    const delay = Number(el.dataset.delay ?? 0);
    const duration = 900;
    formatCount(el, 0);
    const timer = setTimeout(() => {
      const start = performance.now();
      const tick = (now) => {
        const t = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
        formatCount(el, target * eased);
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, delay);
    countTimers.push(timer);
  });
}

/* ---------- Hero payment-flow replay + particles ---------- */

function fireParticles() {
  if (reducedMotion.matches || window.innerWidth < 640) return;
  document.querySelectorAll(".particle-motion").forEach((motion, i) => {
    setTimeout(() => {
      try { motion.beginElement(); } catch { /* SMIL unsupported: paths still draw */ }
    }, 620 + i * 250);
  });
}

function playHeroFlow() {
  if (!dashCard || reducedMotion.matches) return;
  dashCard.classList.remove("play");
  void dashCard.offsetWidth; // restart CSS animations
  dashCard.classList.add("play");
  runCountUps();
  fireParticles();
}

// The first play is pure CSS (class present in HTML); sync count-ups/particles.
runCountUps();
fireParticles();

// Replay gently, only while the hero is on screen and the tab is visible.
if (dashCard && "IntersectionObserver" in window && !reducedMotion.matches) {
  let heroVisible = false;
  let replayTimer = null;
  const schedule = () => {
    clearInterval(replayTimer);
    if (!heroVisible) return;
    replayTimer = setInterval(() => {
      if (!document.hidden) playHeroFlow();
    }, 9000);
  };
  new IntersectionObserver((entries) => {
    heroVisible = entries[0].isIntersecting;
    schedule();
  }, { threshold: 0.25 }).observe(dashCard);
}

/* ---------- Scroll reveals (progressive enhancement) ---------- */

const revealSelectors = [
  ".section .eyebrow", ".section-title", ".section-sub",
  ".step-card", ".bento-card",
  ".create-card", ".dashboard", ".page-head", ".payment", ".create-result", ".pay-empty",
  ".why-copy", ".why-list li",
  ".stellar-card", ".final-cta", ".site-footer .footer-inner", ".footer-base",
];

if ("IntersectionObserver" in window && !reducedMotion.matches) {
  const targets = document.querySelectorAll(revealSelectors.join(","));
  // Stagger siblings that share a parent.
  const seenPerParent = new Map();
  targets.forEach((el) => {
    const parent = el.parentElement;
    const index = seenPerParent.get(parent) ?? 0;
    seenPerParent.set(parent, index + 1);
    el.style.setProperty("--reveal-delay", `${Math.min(index, 5) * 100}ms`);
    el.classList.add("reveal");
  });

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      el.classList.add("in-view");
      observer.unobserve(el);
      // Drop reveal classes after the transition so hover lifts aren't delayed.
      setTimeout(() => el.classList.remove("reveal", "in-view"), 1400);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });

  targets.forEach((el) => observer.observe(el));
}
