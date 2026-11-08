---
name: ui-requirements
description: Combined UI and UX requirements for this project. Use when creating or reviewing screens, components, styling, navigation, feedback, accessibility, or interactions. Combines Apple-inspired interface guidance with explicit rules against generic layouts, decorative effects, filler content, and inconsistent design.
---

# UI and UX Requirements

## Scope and precedence

Keep visual design and user experience guidance together in this file. Read it alongside [AGENTS.md](../../../AGENTS.md). Apply changes within the requested scope; these rules do not authorize redesigning unrelated screens.

The do-and-don't rules below incorporate the supplied `ANTI_SLOP_UI_UX.md`. They take precedence over the general Apple-inspired examples later in this file where they differ. Explicit user instructions and project requirements take precedence over this skill.

## How we implement UI in this repository

**Continue the existing React + Tailwind approach.** A UI task should extend the current components and styling conventions. Do not use it as an opportunity to replace the design system, reorganize styling, or introduce unrelated CSS files.

### Where styling belongs

| Location | Current role and how to extend it |
| --- | --- |
| [Pages](../../../frontend/src/pages/) and feature components | Compose the screen in JSX. Use Tailwind `className` utilities for layout, spacing, colors, typography, borders, responsive behavior, and interaction states. Follow the nearest comparable screen. |
| [Shared UI components](../../../frontend/src/components/ui/) | Reuse `Button`, `FormFields`, `Dialog`, `Badge`, `Alert`, and the other existing primitives. Add a meaningful variant to a shared component when needed instead of recreating its styles on each page. |
| [AppLayout](../../../frontend/src/components/layout/AppLayout.jsx) and [PageShell](../../../frontend/src/components/PageShell.jsx) | Reuse the application frame and page heading/action structure. AppLayout owns the outer width and padding; avoid adding a second competing page wrapper. |
| [Feature style helpers](../../../frontend/src/components/offerings/fieldStyles.js) | Existing helpers share Tailwind class strings for compact fields and row actions. Reuse them within their feature; extract shared helpers only when there is meaningful reuse. |
| [Tailwind configuration](../../../frontend/tailwind.config.js) | The current Tailwind 3 configuration uses an ES-module export. It defines shared keyframes and animation utilities. Extend this file for reusable theme values or animations; do not create a second config. |
| [Global CSS entry point](../../../frontend/src/index.css) | Imported by `main.jsx`; contains Tailwind directives, the global font stack, and body resets. Keep genuinely global base rules and necessary shared CSS overrides here. |
| [PostCSS configuration](../../../frontend/postcss.config.js) | Runs Tailwind and Autoprefixer. Preserve this pipeline unless changing the tooling is explicitly part of the task. |

The current shared controls use neutral gray surfaces/text, indigo actions and focus rings, rounded controls, and Lucide icons. Start with these established components and their values. Tailwind's palette and spacing scale, plus shared component classes, currently provide much of the consistency; do not assume a separate semantic-token or CSS-variable theme already exists.

`frontend/src/App.css` also exists, but it is not currently imported by the application source. Its starter styles are not the design system. Do not revive it as a place for new page styling or copy its unrelated demo rules into the UI.

### Rules for changes

1. Inspect the affected screen, a comparable existing screen, and the shared components before writing new markup or styles.
2. Build ordinary styling with Tailwind in the owning JSX component. Keep reusable behavior and appearance in shared React components or established class helpers.
3. Do not create a `PageName.css`, CSS Module, new `styles/` hierarchy, styled-components setup, or another UI framework for routine UI work. Do not spread overrides across files or use `!important` to fight existing utilities.
4. Use the existing Tailwind configuration for shared keyframes and reusable theme extensions. Keep global CSS small; do not turn `index.css` into a collection of page-specific selectors.
5. Focused custom CSS is an exception for effects or accessibility rules that are clearer there. First check the existing configuration and global entry point. If a separate stylesheet is truly necessary, explain the concrete need, give it a name tied to its owner, import it explicitly, and document its purpose. Do not add disconnected or duplicate stylesheets.
6. Reserve inline styles for values calculated at runtime, such as data-driven dimensions or positions. Use Tailwind for static presentation and avoid long arbitrary-value strings that bypass the shared scale.
7. Check other consumers before changing a shared component. Preserve the existing appearance and behavior outside the requested change, including responsive layouts and accessibility states.
8. Run the frontend checks required by AGENTS.md. Review desktop and mobile behavior for visual changes when browser verification is available.

The visual and interaction examples later in this file describe techniques, not a requirement to create new CSS files, install an animation library, or replace the current implementation.

## Do: establish the task and reuse the design system

- Identify the user, their main task, the product context, brand constraints, technical constraints, and any supplied reference before implementing UI. Use repository context first; ask a short, grouped question only when missing information would materially change the result.
- State the relevant constraints and design direction briefly. For existing screens, derive them from the established style. For a new visual direction, describe the palette, typography, spacing, and mood before building; do not silently replace user constraints.
- Give each screen a clear focal point and primary action. Keep other actions visually secondary and make button labels describe the outcome, such as "Save changes" or "Create course".
- Make the design specific to this product and its users. Every color, font, radius, shadow, icon, and animation should serve a purpose. Remove elements that do not help someone understand or complete a task.
- Reuse existing Tailwind configuration, CSS variables, theme tokens, components, and `lucide-react` icons. Inspect the package manifests before proposing dependencies; examples below do not imply that an animation or component library is installed.
- Use shared tokens for a neutral color scale, a primary accent, semantic state colors, spacing, typography, radii, and a small elevation scale. Extend existing tokens only when necessary; avoid one-off hardcoded values and parallel styling systems.
- Use a deliberate type scale, normally four to six sizes and at most two font families. A single existing system-font family is appropriate when chosen for platform familiarity and legibility. Aim for body text of at least 16px, line-height around 1.5, and readable line lengths around 60–75 characters.
- Establish hierarchy through size, weight, spacing, and contrast. Group related items with whitespace first; add dividers or containers only when they clarify structure.
- Use a consistent grid and spacing scale. Align edges, support narrow screens and RTL content where relevant, and prevent accidental horizontal overflow.
- Preserve keyboard access, visible focus, screen-reader support, and default, hover, active, disabled, loading, empty, and error states. Pair color signals with text, shape, or a meaningful icon.
- Use accurate product content. For prototypes, use clearly illustrative, realistic sample data and include long names, long text, and other edge cases. Never present sample content as verified claims or live data.

## Do not: add generic decoration or misleading content

### Surfaces and layout

- Do not default to purple/blue/pink gradients, gradient headings, neon shadows, glowing dark themes, decorative blobs, auroras, dot grids, or floating shapes.
- Do not apply blur and translucency to every card. Use the existing Apple-inspired material treatment only where it communicates hierarchy or separates overlapping content, with accessible solid fallbacks.
- Do not wrap every element in a rounded card with a shadow. Avoid thick one-sided accent borders and repetitive three-column icon/heading/paragraph grids without a content-driven reason.
- Avoid generic "Welcome to [Product]" heroes with vague taglines and interchangeable buttons. Lead with real product content, a specific value statement, or the user's next action.
- Choose inline editing, a dedicated page, a drawer, or a modal according to the task. Reserve blocking dialogs for interactions that require focused attention.
- Do not add unrequested features, sections, badges, or decorative charts. Charts must represent meaningful data.

### Typography, icons, and images

- Do not choose system fonts, Inter, or Roboto merely by habit, or introduce new fonts without checking the existing typography.
- Avoid random sizes, excessive weights, pervasive uppercase text, and centered long paragraphs. Align body text to its reading direction.
- Do not use emoji as UI icons, place icons beside every heading, or mix icon styles. Use one consistent icon set and stroke treatment.
- Avoid generic stock-photo heroes, blob-person illustrations, and floating 3D shapes. Prefer relevant product screenshots, useful imagery, real data, or no image. Remove broken images and unfinished placeholders.

### Motion and feedback

- Do not use bounce, elastic, or overshoot animations. Use critically damped springs when an interaction needs continuous, interruptible motion; keep overshoot disabled.
- Do not animate everything on scroll. Motion should explain a state change, movement, or confirmation.
- Keep ordinary transitions around 150–250ms with simple easing. Gesture-driven spring settling depends on the interaction rather than a fixed duration; use the minimum motion needed and honor reduced-motion preferences.
- Provide prompt, meaningful feedback and preserve user control. Do not block input while an animation runs or rely on animation to convey essential information.

### Copy and credibility

- Do not invent testimonials, customer logos, usage figures, performance claims, uptime statistics, or social proof.
- Avoid filler such as "Unlock the power of", "Seamlessly", "Elevate your", "Supercharge", "Revolutionize", and "Your all-in-one solution".
- Remove redundant headings and descriptions, vague calls to action, excessive em dashes, and formulaic marketing lists. Write plain, specific copy.
- Do not add "Powered by AI" badges or sparkle icons merely to advertise implementation details.
- Do not ship lorem ipsum, generic "Feature One" sections, or placeholder identities as finished content.

## Workflow and review

1. Establish the task and constraints from the request, current interface, and repository instructions.
2. Briefly identify the tokens, components, hierarchy, and page structure that will support the change.
3. Build the simplest complete version, including relevant loading, empty, error, and accessibility states.
4. Remove unnecessary decoration, repeated containers, redundant copy, and unsupported claims before polishing.
5. Refine with precise values and meaningful product content. Change shared tokens or components when the issue is shared, while checking their other consumers and staying within scope.
6. Follow the validation requirements in AGENTS.md. For visual work, inspect desktop and mobile layouts and exercise affected interactions when browser verification is available; report anything unverified.

When asked to make an interface less generic, first identify the specific problems above, remove unnecessary elements, then refine the palette, typography, graphics, and layout. Match a supplied reference's hierarchy and interaction principles, not merely its colors or effects.

Before delivery, check that:

- [ ] The design and content are specific to this product and the user's task.
- [ ] The main action is clear and competing actions have appropriate emphasis.
- [ ] Colors, spacing, typography, radii, and elevation use shared design values.
- [ ] Accent colors, font families, and type sizes are restrained; semantic colors remain distinguishable.
- [ ] Every container, effect, icon, and image has a useful role.
- [ ] Copy is plain and specific, and no fabricated claims or unfinished placeholders remain.
- [ ] Relevant empty, loading, disabled, and error states are covered.
- [ ] Contrast, keyboard access, visible focus, and assistive-technology support are preserved.
- [ ] Narrow layouts work without accidental overflow.
- [ ] Motion is purposeful, free of bounce, and respects accessibility preferences.

## Apple-inspired interaction and visual guidance

How Apple builds interfaces that stop feeling like a computer and start feeling like an extension of you. This knowledge comes from Apple's WWDC design talks — chiefly *Designing Fluid Interfaces* (WWDC 2018) — distilled and translated into the web platform (CSS, Pointer Events, `requestAnimationFrame`, spring libraries like Motion/Framer Motion).

The through-line: **an interface feels alive when motion starts from the current on-screen value, inherits the user's velocity, projects momentum forward, and can be grabbed and reversed at any instant.** Springs are the tool that makes all of this natural, because they are inherently interruptible and velocity-aware.

## The Core Idea

> "When we align the interface to the way we think and move, something magical happens — it stops feeling like a computer and starts feeling like a seamless extension of us."

An interface is fluid when it behaves like the physical world: things respond instantly, move continuously, carry momentum, resist at boundaries, and can be redirected mid-motion. Everything below is a way to get closer to that.

Apple frames design as serving four human needs: **safety/predictability, understanding, achievement, and joy.** Every rule here serves one of them.

## 1. Response — kill latency

The moment lag appears, the feeling of directness "falls off a cliff." Response is the foundation everything else is built on.

- **Respond on pointer-down, not on release.** Highlight a button the instant it's pressed. Waiting for `click`/touch-up to show feedback feels dead.
- **Be vigilant about every latency.** Audit debounces, artificial timers, transition waits, and the ~300ms tap delay. Anything on the input path that isn't essential is a regression.
- **Feedback must be continuous *during* the interaction, not just at the end.** For a drag, slider, or drawer, update the UI 1:1 with the pointer the whole way through — never animate only when the gesture completes.

```css
/* Feedback lives on the press, and it's instant */
.button:active {
  transform: scale(0.97);
  transition: transform 100ms ease-out;
}
```

## 2. Direct manipulation — 1:1 tracking

> "Touch and content should move together."

When the user drags something, it must stay glued to the finger — and respect the offset from *where they grabbed it*. Snapping to the element's center on grab breaks the illusion immediately.

- Use Pointer Events with `setPointerCapture` so tracking continues even when the pointer leaves the element's bounds.
- Track a short **velocity/position history** (last few `pointermove` events), not just the current point — you'll need velocity at release.

```js
el.addEventListener('pointerdown', (e) => {
  el.setPointerCapture(e.pointerId);
  const grabOffset = e.clientY - el.getBoundingClientRect().top; // respect where they grabbed
  // ...track position + timestamp history for velocity
});
```

## 3. Interruptibility — the single most important principle

> "The thought and the gesture happen in parallel."

Every animation must be interruptible and redirectable at any moment. A user must be able to grab a moving element mid-flight and reverse it without waiting for the animation to finish. A closing modal the user grabs again should follow the finger — not finish closing first, then reopen.

- **Never lock out input during a transition.**
- **Always animate from the *presentation* (current) value, never the target value.** On interrupt, read the element's live on-screen transform and start the new animation from there. Starting from the logical/target value causes a visible jump.
- **Avoid CSS transitions and `@keyframes` for anything gesture-driven** — they can't be smoothly grabbed and reversed mid-flight. Springs animate from the current value by default, which is exactly what interruption needs.
- **When a gesture reverses, blend velocity — don't hard-cut it.** Replacing one animation with another at a reversal creates a velocity discontinuity, a "brick wall." Spring libraries that carry velocity through a re-target avoid it. (This is what iOS's *additive animations* do natively; on the web, choose a spring library that re-targets from the current velocity.)
- **Decompose 2D motion into independent X and Y springs.** A single spring on a 2D distance desyncs when X and Y have different velocities.

## 4. Behavior over animation — use springs

> "Think of animation as a conversation between you and the object, not something prescribed by the interface."

A pre-scripted, fixed-duration animation can't respond to new input. A spring can — new input just changes the target, and the motion stays continuous. Reach for springs for anything a user can touch.

Apple deliberately replaced the physics triplet (mass/stiffness/damping) with two designer-friendly parameters. Think in these:

- **Damping ratio** — controls overshoot. `1.0` = critically damped, no bounce, smooth settle. `< 1.0` = overshoots and oscillates. Lower = bouncier.
- **Response** — how quickly the value reaches the target, in seconds. Lower = snappier. **This is not "duration"** — a spring has no fixed duration; its settle time emerges from the parameters.

**Defaults:**
- Start most UI at **damping `1.0`** (critically damped) — graceful and non-distracting.
- Preserve release velocity for momentum-driven interactions, but keep damping at `1.0` and overshoot disabled under this project's no-bounce rule.

**Project starting values for gesture-driven springs:**

| Interaction | Damping | Response |
| --- | --- | --- |
| Move / reposition (e.g. PiP) | `1.0` | `0.4` |
| Rotation | `1.0` | `0.4` |
| Drawer / sheet | `1.0` | `0.3` |

**Web mapping (Motion / Framer Motion):** when using such a library, keep `bounce: 0` for springs. Use springs where continuity and interruption matter; ordinary state transitions should follow the shorter timing guidance above. These examples do not establish an installed dependency.

```js
import { animate } from 'motion';

// Critically damped default (no overshoot)
animate(el, { y: 0 }, { type: 'spring', bounce: 0, duration: 0.4 });

// Momentum interaction — preserve continuity without bounce
animate(el, { y: target }, { type: 'spring', bounce: 0, duration: 0.4 });
```

## 5. Velocity handoff — the seam between drag and animation

When a gesture ends, the animation must **continue at the finger's exact velocity**, so there's no visible seam between dragging and animating. This is the detail that most separates "fluid" from "fine."

Pass the pointer's release velocity as the spring's initial velocity. Some spring APIs want **relative** velocity — normalize it by the remaining distance to the target:

```
relativeVelocity = gestureVelocity / (targetValue − currentValue)
```

Example: element at `y=50`, target `y=150` (100px to go), finger moving 50px/s → initial spring velocity = `50 / 100 = 0.5`. Framer Motion / Motion take absolute px/s velocity directly (`velocity` option), so you usually hand it the raw value.

## 6. Momentum projection — animate to where the gesture is *going*

> "Take a small input and make a big output."

Don't snap to the nearest boundary from the *release point*. Use velocity to **project the resting position** — exactly like scroll deceleration — then snap to the target nearest that projected point. This is what makes a flick feel like it throws the element.

Apple's exact projection function (from the *Designing Fluid Interfaces* sample code):

```js
// decelerationRate ≈ 0.998 for normal scroll feel; 0.99 for snappier
function project(initialVelocity /* px/s */, decelerationRate = 0.998) {
  return (initialVelocity / 1000) * decelerationRate / (1 - decelerationRate);
}

const projectedEndpoint = currentPosition + project(releaseVelocity);
const target = nearestSnapPoint(projectedEndpoint);   // choose target from the projection
animateSpringTo(target, { velocity: releaseVelocity }); // then hand off velocity (§5)
```

Note: the physics-textbook `v²/(2·decel)` is *not* what Apple ships — use the exponential-decay form above. This is the standard behavior in good bottom-sheets and carousels (Vaul, Embla).

## 7. Spatial consistency — symmetric paths, anchored origins

> "If something disappears one way, we expect it to emerge from where it came."

- **Enter and exit along the same path.** A panel that slides in from the right must dismiss to the right. In-from-right / out-the-bottom feels disconnected and confusing.
- **Anchor interactions to their source.** A menu, popover, or sheet should originate from the element that triggered it — set `transform-origin` to the trigger, so the spatial relationship between button and content is obvious. (This is the same origin-awareness point as popovers scaling from their trigger, not their center.)
- **Mirror the easing on reversible transitions** so the outbound path matches the return path (use inverse cubic-bézier control points for the two directions).

## 8. Hint in the direction of the gesture

Humans predict a final state from a trajectory. Intermediate motion should telegraph where things are going — Control Center modules "grow up and out toward your finger." Make the in-between frames point at the outcome, not just interpolate blindly to it.

## 9. Rubber-banding — soft boundaries

At an edge, resist progressively instead of stopping hard. A hard stop reads as "frozen"; continuous resistance reads as "responsive, but there's nothing more here." Apply damping that increases the further past the boundary the user drags.

```js
// The further past the bound, the less the element follows — real things slow before they stop
function rubberband(overshoot, dimension, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}
```

## 10. Gesture design details (the "feel" checklist)

- **Tap:** highlight on touch-*down* (instant), commit on touch-*up*. Add ~10px of hysteresis/hit padding around the target, and allow cancel-by-dragging-away and back.
- **Drag/swipe:** require a small movement threshold (hysteresis, ~10px) before committing to a direction, then track 1:1.
- **Detect all plausible gestures in parallel from the first move**, then confidently cancel the losers once intent is clear. Avoid recognizers that only report a *final* state (`swipeleft`-type events) — they throw away the continuous tracking you need for feedback.
- **Minimize disambiguation delays.** Double-tap detection unavoidably delays single taps; only pay that cost where double-tap truly exists.

## 11. Frame-level smoothness

Smoothness is about *what's in the frames*, not just the frame rate.

- Keep the per-frame positional change below the perception threshold to avoid strobing.
- For very fast motion, a subtle **motion blur / stretch** encodes speed and reads better than a hard sharp streak.
- `requestAnimationFrame` is the web's display-synced clock (Apple uses `CADisplayLink`). Animate only compositor-friendly properties — `transform` and `opacity` — and hint with `will-change` where motion is imminent.

## 12. Materials & depth — translucency conveys hierarchy

Apple uses translucent materials as a floating functional layer that brings structure without stealing focus. On the web, approximate with `backdrop-filter`.

- **Use translucent nav/toolbars/sheets only when overlap and hierarchy justify them** (`backdrop-filter: blur()` + a semi-transparent background). Use solid surfaces when translucency adds no useful information or compromises legibility.
- **Material weight encodes hierarchy:** darker/heavier materials separate structural regions (sidebars); lighter materials draw attention to interactive elements (buttons). **Never stack a light translucent surface on another** — legibility collapses.
- **Bigger surfaces should read as thicker:** stronger blur + a deeper shadow than small chips. Consider context-aware shadow — heavier over busy/text content for separation, lighter over plain backgrounds.
- **Dim to focus, separate to keep flow.** A modal task pairs the surface with a dimming scrim and pushes the background back/down. A parallel, non-blocking panel uses translucency and offset *without* a scrim so the flow isn't broken. For stacked sheets, progressively dim and push back each parent layer.
- **Vibrancy keeps text legible over changing backgrounds.** Over blurred/translucent surfaces, don't use flat gray text — use higher-contrast, slightly heavier weight, and a small letter-spacing bump. Put color on a solid layer, not the translucent foreground.
- **Scroll edge effects, not hard dividers.** Instead of a 1px border under a sticky header, fade a small blur/gradient mask where content meets floating chrome — only where floating UI actually overlaps content.
- **Keep material transitions restrained.** Prefer short opacity or transform transitions; avoid animating blur merely for decoration and preserve reduced-motion and reduced-transparency fallbacks.

```css
.toolbar {
  background: rgba(255, 255, 255, 0.6);
  backdrop-filter: blur(20px) saturate(180%);
  border-top: 1px solid rgba(255, 255, 255, 0.4); /* bright top edge = light catching the material */
}
```

## 13. Multimodal feedback — motion + sound + haptics

Three rules for combining senses (from *Designing Audio-Haptic Experiences*):

1. **Causality** — it must be obvious what caused the feedback. Trigger it on the actual causal event (the toggle flipping, the item snapping home), and match its character to the action's physicality.
2. **Harmony** — the visual, the sound, and the haptic must fire on the **same frame**. Latency between them destroys the illusion. Don't let a CSS transition lag the audio/haptic (Vibration API).
3. **Utility** — add feedback only where it earns its place. Reserve haptics/sound for meaningful moments (success, error, commit, snap). Over-feedback trains users to ignore all of it.

## 14. Reduced motion & accessibility

Reduced motion doesn't mean *no* feedback — it means a gentler, non-vestibular equivalent. Respond to three independent signals and bake them into your components:

- **`prefers-reduced-motion: reduce`** — replace slides/springs/parallax with short opacity **cross-fades or static transitions**. Drop elastic/overshoot. Keep opacity/color changes that aid comprehension.
- **`prefers-reduced-transparency: reduce`** — make translucent surfaces frostier/solid: raise background opacity, drop the blur.
- **`prefers-contrast: more`** — near-solid backgrounds with a defined, contrasting border.

Also: avoid full-viewport moving backgrounds, slow looping oscillations (near 0.2 Hz / one cycle per 5s), and abrupt brightness jumps (ease dark↔light theme changes). Make large moving objects semi-transparent while they travel, and fade big surfaces out during a large reposition and back in once settled.

```css
@media (prefers-reduced-motion: reduce) {
  .sheet { transition: opacity 200ms ease; transform: none !important; }
}
@media (prefers-reduced-transparency: reduce) {
  .toolbar { background: white; backdrop-filter: none; }
}
```

## 15. Typography — optical sizing, tracking, leading

Apple designs type to change shape with size; the same discipline applies on the web. (From *The Details of UI Typography*, WWDC 2020.)

- **Tracking (letter-spacing) is size-specific — never one value for all sizes.** Large display text wants *negative* tracking (letters read too far apart as they grow); small text wants slightly *positive* tracking for legibility. A fixed `letter-spacing` is wrong somewhere. Tighten headings, leave body near `0`.
- **Leading (line-height) tracks size inversely.** Tight on large headings, looser on body copy. Increase it for scripts with tall ascenders/descenders; tighten it for dense, information-heavy UI.
- **Build hierarchy from weight + size + leading as a set,** not size alone. Emphasize with weight — it adds presence without taking more space.
- **Respect the user's text-size setting** (Dynamic Type). Scale layout *with* the text — spacing in `rem`/`em`, not fixed px — so a larger font doesn't break the layout.
- **Choose typography deliberately and preserve the established family.** A platform system font can support familiarity and legibility; a custom face needs a clear product or brand reason.

```css
:root { font: 100%/1.5 system-ui, sans-serif; } /* body: system font, comfortable leading */

.display {
  font-size: clamp(2rem, 5vw, 4rem);
  line-height: 1.05;        /* tight leading for large text */
  letter-spacing: -0.02em;  /* negative tracking as it grows */
  font-optical-sizing: auto;
}
```

## 16. Design foundations — the eight principles

The motion and craft above serve Apple's eight design principles (*Principles of Great Design*, WWDC 2026). Use these as the names you reason with:

1. **Purpose.** Make with intention; decide what *not* to build. Every feature asks for the user's time, attention, and trust — spend that budget only where it pays off.
2. **Agency.** Keep people in control: offer choices, don't force a single path. Back it with forgiveness — easy undo for slips, a confirmation dialog only for genuinely destructive, irreversible actions (use sparingly; overusing it trains people to click through).
3. **Responsibility.** Act in the user's interest. Privacy: ask at the right moment, only for what's needed, transparently. Safety: anticipate misuse and harm — especially with AI (an allergy-aware recipe app must not suggest a harmful ingredient). Add previews, confirmations, disclaimers; cut a feature whose risk outweighs its value.
4. **Familiarity.** Build on what people already know. Use metaphors that are neither too literal nor too abstract (a trash can means delete), and honor their physics. Be consistent: things that look the same must behave the same and live in the same place (close is always top-left on macOS) so people can predict what happens next. Only break a familiar pattern if you can prove it's better — then test it, don't assume.
5. **Flexibility.** Design for different contexts, devices, and the full range of abilities. Adapt to the platform (iPhone = quick touch; desktop = deep workflows with precise pointer control) and to the situation. Design inclusively (age, language, expertise, accessibility). When no single layout fits everyone, let people personalize — rearrange controls, hide what they don't use.
6. **Simplicity — not minimalism.** Strip the unnecessary so the core purpose shines; burying everything in one place looks minimal but isn't simple. Be concise (plain language, no jargon, fewer steps) and clear (use hierarchy — order, spacing, contrast — so the most important thing is the most obvious). Every element earns its place; sometimes *adding* context simplifies (a video scrubber that shows time remaining). Show the common path first, advanced options one level deeper.
7. **Craft.** Uncompromising attention to detail builds trust. Beautiful typography, colors that adapt to light/dark, clear iconography, and responsive animations that give immediate, natural feedback. Nothing is random — every spacing, timing, and alignment value is a deliberate choice you can defend. Jittery scroll, misaligned icons, and layouts that break on rotation read as carelessness. Craft needs iteration and longevity — keep evolving the design as features and hardware change.
8. **Delight.** The result of getting the other seven right, not confetti tacked on top. Decide the emotion you want people to feel (calm, confident, excited) and reinforce it in every decision.

Tactical rules that serve these:

- **Feedback comes in four kinds:** status, completion, warning, error. Confirm meaningful actions, expose ongoing status, warn before problems, validate inline (not on submit).
- **Wayfinding.** Every screen should answer: Where am I? Where can I go? What's there? How do I get out? Never trap the user.
- **Grouping & mapping.** Proximity implies relationship; place a control near what it affects and arrange controls to mirror what they change. If you need a label to explain a control, the mapping is weak.
- **Direct, specific labels beat safe generic ones.** Name nav items for their contents ("Progress", "Library"), not vague umbrellas ("Home"). Specificity creates predictability.

## 17. Process

- **Prototype interactively — an interactive demo is worth "a million static designs."** You discover the interface by building and playing with it; a working prototype also sets a concrete bar that prevents a mediocre final implementation.
- **Design interaction and visuals together.** "You shouldn't be able to tell where one ends and the other begins." Motion is not a layer added after the pixels.
- **Test with real people in real context**, and review motion with fresh eyes — play it in slow motion / frame-by-frame to catch what's invisible at full speed.

## Quick Reference

| Need | Technique | Concrete value |
| --- | --- | --- |
| Default UI spring | Critically damped, no overshoot | `damping 1.0`, `response 0.3–0.4` |
| Momentum / flick spring | Preserve velocity without bounce | `damping 1.0`, `response 0.3–0.4` |
| Gesture → spring velocity | Hand off release velocity | `gestureVelocity / (target − current)` if normalized |
| Flick landing point | Project momentum | `current + (v/1000)·d/(1−d)`, `d ≈ 0.998` |
| Interrupt cleanly | Start from presentation (live) value | read the on-screen transform |
| Avoid reversal "brick wall" | Carry velocity through re-target | spring that blends velocity |
| Reversible transition | Mirror the easing curve | inverse cubic-bézier |
| Decide reverse vs. commit | Use velocity **sign**, not position | at release |
| 1:1 drag | Pointer Events + capture | respect the grab offset |
| Feedback | On pointer-down, continuous | never only at the end |
| Boundary | Rubber-band, don't hard-stop | progressive resistance |
| Translucent chrome | `backdrop-filter` layer | content scrolls under |
| Type tracking | Size-specific, never fixed | tighten large text (`-0.02em`), body near `0` |
| Reduced motion | Cross-fade, not slide/spring | `@media (prefers-reduced-motion)` |
