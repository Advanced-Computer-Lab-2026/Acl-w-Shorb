// Sprint 3 B5 (Bachleor.md): the proposal form's values, checks and request body (shared by ProposalForm and the page).
export const FIELD_OF = { supervisorId: 'supervisor', coSupervisorId: 'coSupervisor' };
export const skillList = (text) => [...new Set(text.split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean))];
export const needsPartner = (v) => v.type === 'industry' || v.location === 'company';

export const emptyProposal = () => ({
  title: '', description: '', supervisorId: '', coSupervisorId: '', type: '', location: 'guc_cairo', partner: '', skills: '', motivation: '',
});

export const proposalToValues = (p) => ({
  title: p.title,
  description: p.description,
  supervisorId: p.supervisor ? String(p.supervisor.id) : '',
  coSupervisorId: p.coSupervisor ? String(p.coSupervisor.id) : '',
  type: p.type,
  location: p.location || 'guc_cairo',
  partner: p.partner || '',
  skills: (p.skills || []).join(', '),
  motivation: p.motivation,
});

export function validateProposal(v, L) {
  const e = {};
  const len = (s) => s.trim().length;
  if (len(v.title) < L.TITLE_MIN || len(v.title) > L.TITLE_MAX) e.title = `Enter ${L.TITLE_MIN}–${L.TITLE_MAX} characters`;
  if (len(v.description) < L.DESCRIPTION_MIN) e.description = `Describe the project in at least ${L.DESCRIPTION_MIN} characters`;
  if (len(v.description) > L.DESCRIPTION_MAX) e.description = `Keep it to ${L.DESCRIPTION_MAX} characters`;
  if (!v.supervisorId) e.supervisorId = 'Choose the doctor you would like to supervise you';
  if (!v.type) e.type = 'Choose a type';
  if (needsPartner(v) && !v.partner.trim()) e.partner = 'Name the partner company';
  const skills = skillList(v.skills);
  if (skills.length > L.MAX_SKILLS) e.skills = `At most ${L.MAX_SKILLS} skills`;
  if (len(v.motivation) < L.MOTIVATION_MIN) e.motivation = `Write at least ${L.MOTIVATION_MIN} characters`;
  if (len(v.motivation) > L.MOTIVATION_MAX) e.motivation = `Keep it to ${L.MOTIVATION_MAX} characters`;
  return e;
}

export const proposalBody = (v) => ({
  title: v.title.trim(),
  description: v.description.trim(),
  supervisorId: v.supervisorId,
  coSupervisorId: v.coSupervisorId || null,
  type: v.type,
  location: v.location,
  partner: v.partner.trim(),
  skills: skillList(v.skills),
  motivation: v.motivation.trim(),
});

