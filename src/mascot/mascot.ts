/**
 * The landing page mascot: a stick figure that sits on the edges of whatever is on screen and leaps to a new one
 * as the reader scrolls. Decorative only, so it ignores the pointer and is hidden from assistive technology.
 */
import gsap from 'gsap';
import StickMan from './stickman.js';
import { chooseLedge, isComfortable, jumpArc, seatX, styleFor, type Ledge, type Point, type Style, type View } from '../lib/perch';

/** Things that can be sat on. */
const PERCHES = [
  '.lp-eyebrow',
  '.lp-chart-badge',
  '.lp-layout-tabs',
  '.lp-copy-btn',
  '.lp-hero__title',
  '.lp-hero__ctas .lp-btn',
  '.lp-window',
  '.lp-pnode',
  '.lp-section__title',
  '.lp-card',
  '.lp-step',
  '.lp-code-card',
  '.lp-faq details',
  '.lp-cta-box',
  '.lp-footer__inner',
].join(',');

// The rig draws a figure about 700 units tall with its soles at y = 0; the viewBox leaves room for flips.
const BOX = { x: -450, y: -950, w: 900, h: 1150 };
/** How far the soles hang below a ledge when seated, in rig units. */
const SEAT = 150;
/** Length of one moonwalk slide, in rig units. */
const SLIDE = 92;
const SHIRT = '#f97316';

// Sitting on an edge, seen from the front: knees out a little, feet dangling, hands resting beside the hips.
const SIT = {
  hipY: 8,
  footLX: -62, footRX: 48, footLY: -14, footRY: -14, footLR: -22, footRR: -22, kneeL: -1, kneeR: 1,
  armLA: 34, armLB: -12, armRA: 34, armRB: -12,
};
const CROUCH = { hipY: 84, torso: 8, armLA: -30, armLB: -10, armRA: -30, armRB: -10, footLX: -96, footRX: 76, squash: 0.08 };
const LEAP = { hipY: -10, armLA: 150, armLB: 18, armRA: 150, armRB: 18, footLY: -30, footRY: -10, footR: -40, squash: -0.1, spread: 1.3 };
const TUCK = { hipY: 30, armLA: 112, armLB: 40, armRA: 112, armRB: 40, footLX: -130, footRX: 110, footLY: -92, footRY: -92, footLR: 20, footRR: 20, squash: 0 };

// Hanging by the hands, legs dangling under him. His arms stretch like a monkey's to reach above his head.
const DANGLE = { hipY: -8, footLX: -48, footRX: 38, footLY: 14, footRY: 14, footLR: -34, footRR: -34, kneeL: -1, kneeR: 1, armLen: 2.1, spread: 0.4 };
/**
 * `grip` is where the holding hand is, in rig units from the soles; the figure swings about it. `rest` is the
 * angle at which the body's weight hangs straight below that point.
 */
const HANGS = [
  { pose: { ...DANGLE, armLA: 158, armRA: 145, armLB: 10, armRB: 10 }, grip: { x: 30, y: -795 }, rest: -4 },
  { pose: { ...DANGLE, armRA: 154, armRB: 8, armLA: 24, armLB: 8, head: -13, footLX: -70, footLY: -10 }, grip: { x: 202, y: -835 }, rest: -22 },
];
/** The moonwalk's sliding pose; `f` is the way he faces, which is away from where he travels. */
const moonwalk = (f: number) => ({
  turn: f * 0.9, hipY: 14, torso: f * 5, head: f * 6, footLD: f, footRD: f, kneeL: f, kneeR: f,
  armLA: -f * 24, armLB: -f * 30, armRA: f * 20, armRB: f * 34,
});

const pose = (p: Record<string, number>) => StickMan.body(p);
/** `footR` is a shorthand the rig only expands inside its own API. */
const both = ({ footR, ...p }: Record<string, number>) => (footR === undefined ? p : { ...p, footLR: footR, footRR: footR });

export function startMascot(): void {
  const layer = document.createElement('div');
  layer.className = 'lp-mascot';
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.testid = 'lp-mascot';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`);
  layer.appendChild(svg);
  document.body.appendChild(layer);

  // Theme variables, so the figure follows the light/dark switch by itself.
  const man = new StickMan(svg, {
    groundY: 0, // soles at y = 0 of the viewBox
    look: {
      ink: 'var(--lp-text)',
      paper: 'var(--lp-surface-strong)',
      skin: 'var(--lp-surface-strong)',
      hair: 'var(--lp-surface-strong)',
      shirt: SHIRT,
      shorts: 'var(--lp-surface-strong)',
      shoes: 'var(--lp-accent)',
      mouth: 'var(--lp-text)',
      eye: 'var(--lp-surface-strong)',
      width: 17,
    },
  });
  man.emote('smile', { faceOnly: true });

  let scale = 0.15;
  let perch: Element | null = null;
  let style: Style = 'sit';
  /** Position along the ledge, 0 left end to 1 right end. */
  const along = { at: 0.8 };
  /** Degrees the whole figure is swung about `pivot`, the point of him that rests on the perch. */
  const spin = { deg: 0 };
  /** Soles when sitting or standing, the holding hand when hanging. Rig units from the soles. */
  const pivot = { x: 0, y: 0 };
  let hang = HANGS[0];
  /** 0 standing on the ledge, 1 sitting on it. */
  const seated = { v: 0 };
  /** Where the soles are (page pixels) while not attached to a perch. */
  let air: Point = { x: window.innerWidth * 0.8, y: window.scrollY - 40 };
  let jumping = false;
  let idle: gsap.core.Timeline | null = null;
  let rest: gsap.core.Tween | null = null;

  const view = (): View => ({
    width: document.documentElement.clientWidth,
    height: window.innerHeight,
    nav: document.querySelector<HTMLElement>('.lp-nav')?.offsetHeight ?? 0,
    unit: scale,
  });

  /** An element's box. Headings are measured by their first line, not their full-width box. */
  const ledgeOf = (el: Element): Ledge => {
    const box = el.getBoundingClientRect();
    if (el.matches('.lp-hero__title, .lp-section__title')) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const line = range.getClientRects()[0];
      if (line) return { left: line.left, top: line.top + line.height * 0.16, width: line.width, height: box.height };
    }
    return { left: box.left, top: box.top, width: box.width, height: box.height };
  };

  /** Where the soles belong for the current style on this element, in page pixels. */
  const onPerch = (el: Element): Point => {
    const ledge = ledgeOf(el);
    // Hanging from the bottom edge, fingers just over it.
    const y = style === 'hang' ? ledge.top + ledge.height - 2 : ledge.top;
    return { x: seatX(ledge, along.at, view().width) + window.scrollX, y: y + window.scrollY };
  };

  const draw = (at: Point) => {
    const drop = seated.v * SEAT;
    const left = at.x + (BOX.x - pivot.x) * scale;
    const top = at.y + (BOX.y - pivot.y + drop) * scale;
    svg.style.transformOrigin = `${(pivot.x - BOX.x) * scale}px ${(pivot.y - BOX.y) * scale}px`;
    svg.style.transform = `translate(${left}px, ${top}px) rotate(${spin.deg}deg)`;
  };
  const settle = () => {
    if (!jumping && perch) draw((air = onPerch(perch)));
  };

  const measure = () => {
    scale = window.innerWidth < 640 ? 0.11 : 0.15;
    svg.style.width = `${BOX.w * scale}px`;
    svg.style.height = `${BOX.h * scale}px`;
    settle();
  };

  const stopIdle = () => {
    idle?.kill();
    rest?.kill();
    man.lookAt();
  };

  /** Moonwalk to the other end of the ledge, pop up on the toes, then slide back. */
  const dance = () => {
    const from = along.at;
    const to = from > 0.5 ? 0.03 : 0.97;
    const f = to > from ? -1 : 1;
    const span = Math.max(0, (perch ? ledgeOf(perch).width : 0) - 72);
    const slides = Math.max(1, Math.round((Math.abs(to - from) * span) / (SLIDE * scale)));
    const half = (f * SLIDE) / 2;
    man.emote('smug', { faceOnly: true });
    const tl = gsap
      .timeline({ onComplete: dance })
      .to(man.state, { ...pose({ ...moonwalk(f), footLX: -half, footLR: -42, footLY: -24, footRX: half }), duration: 0.4 });
    for (let i = 0; i < slides; i++) {
      // One foot stays put on its toe while the other slides back flat; the body travels exactly one slide.
      const [toe, flat] = i % 2 ? ['R', 'L'] : ['L', 'R'];
      const sway = i % 2 ? -24 : 24;
      tl.to(man.state, { [`foot${toe}X`]: half, [`foot${flat}X`]: -half, armLA: sway, armRA: -sway, duration: 0.42, ease: 'sine.inOut' }, `slide${i}`)
        .to(along, { at: from + ((to - from) * (i + 1)) / slides, duration: 0.42, ease: 'sine.inOut', onUpdate: settle }, `slide${i}`)
        .to(man.state, { [`foot${toe}R`]: 0, [`foot${toe}Y`]: 0, [`foot${flat}R`]: -42, [`foot${flat}Y`]: -24, duration: 0.13, ease: 'power2.out' });
    }
    tl.to(man.state, { footLX: -26, footRX: 26, footLR: -46, footRR: -46, footLY: -30, footRY: -30, hipY: 0, armLA: 70, armRA: 70, duration: 0.25, ease: 'back.out(2)' })
      .to({}, { duration: 0.8 })
      .to(man.state, { ...pose({ turn: f * 0.25 }), duration: 0.35 })
      .to({}, { duration: 1.4 });
    idle = tl;
  };

  /** What he does while he stays put. Kept quiet, so it does not pull the eye from the page. */
  const startIdle = () => {
    stopIdle();
    if (style === 'walk') {
      dance();
    } else if (style === 'hang') {
      // An easy pendulum about the hand.
      idle = gsap
        .timeline({ repeat: -1, defaults: { ease: 'sine.inOut', onUpdate: settle } })
        .to(spin, { deg: hang.rest + 13, duration: 0.8 })
        .to(spin, { deg: hang.rest - 13, duration: 1.6 })
        .to(spin, { deg: hang.rest, duration: 0.8 });
    } else {
      idle = gsap
        .timeline({ repeat: -1, defaults: { duration: 0.9, ease: 'sine.inOut' } })
        .to(man.state, { footLY: -40, footLR: -36 })
        .to(man.state, { footLY: -14, footLR: -22, footRY: -40, footRR: -36 })
        .to(man.state, { footRY: -14, footRR: -22 });
    }
    rest = gsap.delayedCall(16 + Math.random() * 8, () => hop());
  };

  /** Leap to another perch in view, if there is one. */
  const hop = (): boolean => {
    if (jumping) return false;
    const els = [...document.querySelectorAll(PERCHES)];
    const current = perch ? els.indexOf(perch) : -1;
    const here: Point = { x: air.x - window.scrollX, y: air.y - window.scrollY };
    const ledges = els.map(ledgeOf);
    const next = chooseLedge(ledges, view(), here, current);
    if (!next) return false;

    jumping = true;
    stopIdle();
    const target = els[next.index];
    const wasHanging = style === 'hang';
    perch = target;
    style = styleFor(ledges[next.index], view().width);
    along.at = next.fraction;
    if (style === 'hang') hang = HANGS[Math.random() < 0.5 ? 0 : 1];
    layer.dataset.state = 'jumping';

    const from = { ...air };
    const goal = onPerch(target);
    // A long way off screen: come in from just past the edge instead of crossing the whole page.
    const top = window.scrollY - 60;
    const bottom = window.scrollY + window.innerHeight + 700 * scale;
    from.y = Math.min(Math.max(from.y, top), bottom);

    const facing = goal.x >= from.x ? 1 : -1;
    const distance = Math.hypot(goal.x - from.x, goal.y - from.y);
    const flight = Math.min(0.9, 0.45 + distance / 1800);
    const hanging = style === 'hang';
    // Grabbing and letting go are swings of their own.
    const flip = !hanging && !wasHanging && distance > 320 && Math.random() < 0.5;
    const turned = flip ? facing * 360 : 0;
    const progress = { p: 0 };
    const fly = () => draw((air = jumpArc(from, onPerch(target), progress.p)));
    man.emote('excited', { faceOnly: true });

    const leap = gsap.timeline({
      onComplete: () => {
        jumping = false;
        layer.dataset.state = 'sitting';
        layer.dataset.style = style;
        layer.dataset.perch = target.className;
        man.state.rot = 0;
        settle();
        startIdle();
        follow();
      },
    });

    if (wasHanging) {
      // pump back, swing forward and let go
      leap
        .to(spin, { deg: spin.deg + facing * 24, duration: 0.24, ease: 'sine.inOut', onUpdate: () => draw(from) })
        .to(spin, { deg: spin.deg - facing * 30, duration: 0.24, ease: 'sine.in', onUpdate: () => draw(from) });
    } else {
      // gather, getting up off the ledge
      leap
        .to(seated, { v: 0, duration: 0.14, ease: 'power1.out', onUpdate: () => draw(from) })
        .to(man.state, { ...pose(both(CROUCH)), turn: facing * 0.55, footLD: facing, footRD: facing, duration: 0.14 }, 0)
        .to(man.state, { ...pose(both(LEAP)), turn: facing * 0.55, duration: 0.1, ease: 'power2.in' });
    }

    // fly; the landing spot is re-read every frame in case the page shifts underneath
    leap
      .to(progress, { p: 1, duration: flight, ease: 'sine.inOut', onUpdate: fly }, 'air')
      .to(pivot, { ...(hanging ? hang.grip : { x: 0, y: 0 }), duration: flight, ease: 'sine.inOut' }, 'air')
      .to(spin, { deg: hanging ? hang.rest + facing * 26 : 0, duration: flight, ease: 'power1.inOut' }, 'air')
      .to(man.state, { ...pose(TUCK), turn: facing * 0.3, rot: flip ? turned : facing * 14, pivY: 430, duration: flight * 0.6, ease: 'power1.inOut' }, 'air')
      .to(
        man.state,
        { ...pose(hanging ? hang.pose : { ...both(LEAP), armLA: 110, armRA: 110 }), rot: turned, turn: 0, duration: flight * 0.4 },
        `air+=${flight * 0.6}`,
      );

    // land
    leap.call(() => void man.emote(hanging ? 'wink' : 'happy', { faceOnly: true }));
    if (style === 'sit') {
      leap
        .to(man.state, { ...pose(both(CROUCH)), rot: turned, duration: 0.1, ease: 'power2.out' })
        .to(seated, { v: 1, duration: 0.36, ease: 'back.out(1.7)', onUpdate: () => draw(onPerch(target)) })
        .to(man.state, { ...pose(SIT), rot: turned, duration: 0.36, ease: 'back.out(1.7)' }, '<');
    } else if (hanging) {
      // his weight carries on forward, then the swing dies down
      const swing = (deg: number, duration: number) =>
        leap.to(spin, { deg: hang.rest + facing * deg, duration, ease: 'sine.inOut', onUpdate: () => draw(onPerch(target)) });
      swing(-22, 0.42);
      swing(15, 0.45);
      swing(-9, 0.45);
      swing(0, 0.4);
    } else {
      leap
        .to(man.state, { ...pose(both(CROUCH)), rot: turned, duration: 0.12, ease: 'power2.out' })
        .to(man.state, { ...pose({}), rot: turned, duration: 0.3, ease: 'back.out(1.6)' });
    }
    leap.call(() => void man.emote('smile', { faceOnly: true }));
    return true;
  };

  // Follow the reader: leap as soon as the current branch leaves the comfortable part of the screen.
  let pending = 0;
  const follow = () => {
    if (pending) return;
    pending = window.setTimeout(() => {
      pending = 0;
      if (!jumping && (!perch || !isComfortable(ledgeOf(perch), view()))) hop();
    }, 220);
  };

  window.addEventListener('scroll', follow, { passive: true });
  window.addEventListener('resize', () => {
    measure();
    follow();
  });
  // Layout can move under a seated figure: web fonts, an opened FAQ entry, the preview layout tabs.
  new ResizeObserver(settle).observe(document.body);
  document.addEventListener('click', () => requestAnimationFrame(settle));
  window.addEventListener('pointermove', event => {
    if (jumping || style !== 'sit') return;
    const box = svg.getBoundingClientRect();
    man.lookAt(BOX.x + (event.clientX - box.left) / scale, BOX.y + (event.clientY - box.top) / scale);
  }, { passive: true });

  Object.assign(man.state, pose(TUCK));
  measure();
  draw(air);
  hop();
}
