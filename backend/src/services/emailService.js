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
    return;
  }
  await t.sendMail({ from: `"USMS" <${process.env.SMTP_USER}>`, to, subject, text, html });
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
