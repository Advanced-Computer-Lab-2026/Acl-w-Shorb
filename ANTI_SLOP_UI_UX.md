# ANTI-SLOP UI/UX INSTRUCTIONS

> Read this file before writing or changing any UI. These rules apply to every screen, component, and style you produce. If a rule conflicts with a default habit of yours, follow the rule.

**What "slop" is:** generic, template-looking UI that makes no real decisions. 
**Smell test:** if you could paste this UI onto a completely different product and nothing would feel wrong, it is slop. Good design is specific to *this* product and *this* user.

---

## 0. Core Principles

1. **Decide, don't default.** Every color, font, radius, shadow, and animation must have a reason tied to the product. "It looks modern" is not a reason.
2. **Subtract before you add.** Your tendency is to add extra cards, badges, gradients, icons, sections, and caveats. Resist it. Remove everything that does not help the user complete their task.
3. **Design the whole, not the spot.** Do not patch individual elements one at a time. Fix the system (tokens, layout, hierarchy) first, then the details. Spot-fixing produces inconsistency.
4. **Constraints come first.** Before designing, establish the constraints (see Section 1) and never violate them.
5. **Real content over filler.** Use realistic data and copy. Never ship lorem ipsum, "Feature One / Feature Two", or "John Doe".
6. **Function over decoration.** If an element has no job, delete it.

---

## 1. Before You Build: Gather Context

Do not start coding UI until you know (ask the user if unclear, in one short batch of questions):

- **Who** is the user, and what is the **one main task** they come to do?
- **What product type** is it (dashboard, landing page, tool, store, portfolio)?
- **Brand constraints:** existing colors, fonts, logo, tone of voice.
- **Technical constraints:** framework, component library, browser/device targets, accessibility needs.
- **Reference:** a screenshot, a site, or a written description of the desired style. Prefer a concrete reference over adjectives like "clean" or "modern".

Write the constraints down as a short list at the top of your work and treat them as fixed. Constraints can only be added or removed by the user, not quietly changed by you.

If the user gives no style direction, **propose one specific direction** (palette, 2 fonts, spacing scale, mood) and state it before building, instead of silently falling back to defaults.

---

## 2. The Slop Blacklist (Do NOT do these)

### Color & Surfaces
- No purple/blue/pink gradient backgrounds or gradient hero sections by default.
- No gradient text on headings.
- No glassmorphism (blur + translucent cards) unless the brand genuinely calls for it.
- No neon/glow box-shadows on dark backgrounds.
- No "dark mode with glowing accent" as a default look.
- No decorative blobs, aurora backgrounds, grid/dot patterns, or floating shapes used only to fill space.

### Layout & Components
- Do not put every element in a rounded card with a soft drop shadow. Not everything needs a container.
- No one-sided thick colored borders (left/top accent stripe) as a lazy highlight.
- No endless identical 3-column "icon above heading + short paragraph" feature grids.
- No generic hero: "Welcome to [Product]" + vague tagline + two buttons. Lead with the user's first action, a real value statement, or real product content.
- No fake social proof: invented testimonials, fake logos, fake metrics, "Trusted by 10,000+ teams".
- No stat bars / "99.9% uptime / 24/7 support / 10x faster" filler rows.
- No decorative sparklines or tiny charts that don't show real data.
- Avoid modals for everything. Use inline editing, pages, or drawers when appropriate.

### Typography
- No default system/Inter/Roboto stack used without thought. Choose fonts deliberately (max **2 families**).
- No random font sizes. Use a **type scale** (about 4–6 sizes total) and stick to it.
- No center-aligned long paragraphs. Body text is left-aligned (or right-aligned for RTL languages).
- No ALL-CAPS everywhere, no excessive bold, no mixing many weights.

### Icons, Imagery & Illustration
- No emoji used as icons or bullet points in UI.
- No icon next to every single heading or list item.
- Use **one** consistent icon set (same stroke width, same style).
- No generic stock-illustration styles (blob people, floating 3D shapes) or stock-photo heroes. Use real screenshots, real product visuals, real data, or nothing.
- No broken or placeholder images left in.

### Motion
- No bounce/elastic/overshoot animations.
- No animating everything on scroll. Motion must explain a state change (appear, move, confirm), not decorate.
- Keep transitions short (about 150–250 ms) with simple easing. Respect `prefers-reduced-motion`.

### Copy
- No filler phrases: "Unlock the power of…", "Seamlessly…", "Elevate your…", "Supercharge…", "Revolutionize…", "Your all-in-one solution".
- No redundant text: heading says "Our Features", subheading says "Explore our features".
- No "Powered by AI" badges or sparkle icons just to signal AI. Users care that it works, not how.
- No em-dash-heavy, rhythm-of-three marketing prose. Write plainly and specifically.
- Buttons use verbs that say what happens: "Save changes", "Create invoice", not "Submit" or "Get started" everywhere.

### Buttons & Interaction
- Not every button is primary. One primary action per view; the rest are secondary/tertiary/ghost.
- Do not rely on color alone to signal state (add text, icon, or shape).

---

## 3. What to Do Instead (Positive Rules)

### 3.1 Hierarchy
- Each screen has **one clear focal point** and one primary action.
- Establish hierarchy through **size, weight, spacing, and contrast**, not through boxes and borders.
- Group related items with whitespace first; use dividers or cards only when grouping is otherwise unclear.

### 3.2 Design Tokens (define once, reuse everywhere)
Create and use tokens (CSS variables / theme config) for:
- **Colors:** 1 neutral scale (background, surface, border, text, muted text), 1 primary accent, and semantic colors (success, warning, error, info). Limit accents. Text must meet contrast requirements.
- **Spacing:** a fixed scale (e.g. 4/8/12/16/24/32/48/64). No arbitrary pixel values.
- **Type scale:** defined sizes, weights, line-heights.
- **Radius:** pick a small set (e.g. one for controls, one for containers). Be consistent. Not everything needs to be 16px+ rounded.
- **Elevation:** one shadow system with 2–3 levels, used sparingly.

No hardcoded one-off colors, spacings, or radii in components.

### 3.3 Color
- Start neutral. Add **one** accent color with a purpose (primary actions, links, focus, key data).
- Derive the palette from the brand or the product's domain, not from a trendy gradient.
- Reserve saturated colors for things that need attention.

### 3.4 Typography
- Pick a deliberate pairing (or a single family with good weight range).
- Body text 16px minimum on web; line-height about 1.5; line length about 60–75 characters.
- Use real hierarchy: page title, section title, body, caption, and nothing more.

### 3.5 Layout & Spacing
- Use a consistent grid and generous, rhythmic spacing. Cramped *and* overly airy are both slop.
- Align edges. Misaligned elements read as unfinished.
- Design **mobile-first / responsive**. Test narrow widths. Nothing should overflow or scroll horizontally by accident.

### 3.6 Components
- Reuse components from the project's existing library (shadcn/ui, MUI, etc.) or create your own small set. Do not hand-roll a slightly different button on every page.
- Use consistent states: default, hover, focus, active, disabled, loading, error, empty.
- Focus rings must be visible. Everything must be keyboard accessible.

### 3.7 Content & Data
- Use realistic sample data (real-looking names, dates, numbers, edge cases like long text).
- Design the **empty, loading, and error states**. These are where slop hides.
- Show real product UI instead of abstract decoration whenever possible.

### 3.8 Be Specific to the Product
- Let the domain shape the UI. A finance tool, a candle shop, and a security dashboard should not look alike.
- Add **one or two distinctive, intentional choices** (a custom layout idea, a signature color use, a particular type treatment) rather than ten generic effects.

---

## 4. Workflow You Must Follow

1. **Gather context** (Section 1). State constraints.
2. **Plan the system first:** tokens, type scale, spacing, component list, page structure. Write it in a few lines.
3. **Build the simplest version** that does the job. No extras.
4. **Run the Slop Check** (Section 5) on your own output.
5. **Remove** anything that fails or has no clear purpose.
6. **Then refine** specifics (color, font, graphics) with precise values, not vague words.
7. When the user asks for changes, apply them **at the system level** (change the token or shared component) instead of patching one element.

### When asked to "de-slopify" or "make it less AI-looking"
Do **not** just make small random tweaks. Follow this order:
1. Identify the telltale signs present (use Section 2).
2. **Remove the fluff first:** gradients, extra cards, decorative icons, filler copy, unneeded sections.
3. **Then get specific** about:
   - **Colors:** exact palette with hex values and roles.
   - **Fonts:** exact families, sizes, weights.
   - **Graphics:** what to use (real screenshots, simple geometric shapes, none).
4. If a reference image or style description is provided, match its principles, not just its surface.
5. Re-run the Slop Check.

---

## 5. Slop Check (run before delivering)

Answer each honestly. Fix every "no".

- [ ] Could this UI belong to a totally different product? (If yes, make it specific.)
- [ ] Is there exactly one primary action per screen?
- [ ] Are colors, fonts, spacing, and radii all coming from tokens?
- [ ] Is there at most 1 accent color and at most 2 font families?
- [ ] Are there 6 or fewer font sizes in use?
- [ ] Did I remove all decoration that has no job (gradients, glows, blobs, extra shadows)?
- [ ] Is every icon from one set, and only used where it helps?
- [ ] Is all copy specific, plain, and free of buzzwords and duplicates?
- [ ] Are there any fake stats, logos, or testimonials? (Remove them.)
- [ ] Do empty, loading, and error states exist?
- [ ] Is text contrast sufficient and is everything keyboard-accessible with visible focus?
- [ ] Does it work at mobile width without overflow?
- [ ] Are animations purposeful, short, and free of bounce?
- [ ] Is realistic content used instead of placeholders?

---

## 6. Communication Rules for the Agent

- Do not add features, sections, or UI that were not requested.
- Do not pad responses with unnecessary caveats or explanations.
- If you make a design decision, state it in one line with the reason.
- If context is missing and it would change the design, ask a short question before building.
- Prefer showing a restrained, working result over an ambitious, flashy one.

---

## 7. One-Line Summary

**Decide on purpose, remove what does nothing, use a consistent system, and make it specific to this product.**
