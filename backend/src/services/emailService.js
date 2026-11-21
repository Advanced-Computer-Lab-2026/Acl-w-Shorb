// Sends emails through the team Gmail (SMTP_USER / SMTP_PASS in .env).
// If those are missing, the email is printed in the backend terminal instead so development never blocks.
import nodemailer from 'nodemailer';

let transporter = null;

function getTransporter() {
  const { SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_USER || !SMTP_PASS) return null;
  transporter ??= nodemailer.createTransport({ service: 'gmail', auth: { user: SMTP_USER, pass: SMTP_PASS } });
  return transporter;
}

export async function sendEmail({ to, subject, text, html }) {
  const t = getTransporter();
  if (!t) {
    console.log(`\n[email] SMTP not configured, printing instead.\nTo: ${to}\nSubject: ${subject}\n${text}\n`);
    return { delivered: false };
  }
  await t.sendMail({ from: `"USMS" <${process.env.SMTP_USER}>`, to, subject, text, html });
  return { delivered: true };
}

export function sendPasswordResetCode(user, code, minutes) {
  return sendEmail({
    to: user.email,
    subject: 'Your USMS password reset code',
    text: `Hello ${user.fullName},\n\nYour password reset code is ${code}. It expires in ${minutes} minutes.\n`
      + 'If you did not ask to reset your password, you can ignore this email.',
    html: `<p>Hello ${user.fullName},</p>
      <p>Your password reset code is:</p>
      <p style="font-size:28px;font-weight:bold;letter-spacing:6px;color:#4f46e5">${code}</p>
      <p>It expires in ${minutes} minutes.</p>
      <p style="color:#6b7280">If you did not ask to reset your password, you can ignore this email.</p>`,
  });
}

export function sendAdvisorMembershipEmail(advisor, action) {
  const added = action === 'added';
  const subject = added
    ? 'You were added to the USMS advising system'
    : 'You were removed from the USMS advising system';
  const line = added
    ? 'The coordinator has added you to the advising system. You can now be assigned advising students.'
    : 'The coordinator has removed you from the advising system. Your previous actions remain in the schedule history.';

  return sendEmail({
    to: advisor.email,
    subject,
    text: `Hello ${advisor.fullName},\n\n${line}\n`,
    html: `<p>Hello ${advisor.fullName},</p><p>${line}</p>`,
  });
}
