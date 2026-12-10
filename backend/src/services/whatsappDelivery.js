export function outboundTemplate() {
  const name = process.env.WHATSAPP_UPDATE_TEMPLATE?.trim();
  return name ? { name, language: { code: process.env.WHATSAPP_UPDATE_TEMPLATE_LANGUAGE || 'en_US' } } : null;
}

export async function sendWhatsAppText(destination, reply, template) {
  const {
    WHATSAPP_PHONE_NUMBER_ID: id,
    WHATSAPP_ACCESS_TOKEN: token,
    WHATSAPP_API_VERSION: version = 'v25.0',
  } = process.env;
  const body = reply.length > 4096 ? `${reply.slice(0, 4095).toWellFormed()}…` : reply;
  const parameter = template && body.replace(/\s+/g, ' ').slice(0, 950).toWellFormed();
  const message = template ? { type: 'template', template: {
    ...template,
    components: [{ type: 'body', parameters: [{ type: 'text', text: parameter }] }],
  } } : { type: 'text', text: { body } };
  const response = await fetch(`https://graph.facebook.com/${version}/${id}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...destination, ...message }),
    signal: AbortSignal.timeout(5000),
  });
  // Headers establish acceptance or rejection even if closing the response body fails.
  await response.body?.cancel().catch(() => {});
  return response.status;
}
