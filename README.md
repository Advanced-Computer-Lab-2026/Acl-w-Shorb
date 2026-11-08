# Acl-w-Shorb

## Frontend design guidance

The [UI and UX requirements skill](.github/skills/ui-requirements/SKILL.md) combines visual design and user experience guidance in one file. It covers Apple-inspired interfaces, typography, motion, accessibility, and do-and-don't rules against generic layouts, unnecessary decoration, and filler content. Read it alongside the [repository instructions](AGENTS.md) before making UI changes.

See [how we implement UI](.github/skills/ui-requirements/SKILL.md#how-we-implement-ui-in-this-repository) for the existing React + Tailwind workflow, shared components, and where styles belong. Continue that structure when adding or changing screens.

For GitHub Copilot, the skill lives in `.github/skills/ui-requirements/`. In Copilot Chat's Agent mode, you can ask:

> Use the ui-requirements skill to update this page. Follow AGENTS.md and preserve the existing project style.

Keep application and implementation conventions in `AGENTS.md`, and maintain the combined design guidance in `.github/skills/ui-requirements/SKILL.md`.
