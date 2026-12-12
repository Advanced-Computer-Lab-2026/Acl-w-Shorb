const groqEndpoint = 'https://api.groq.com/openai/v1/chat/completions';

async function postChat(endpoint, body, timeout, headers = {}) {
  if (timeout <= 0) throw new Error('Chat deadline exceeded');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {'Content-Type':'application/json', ...headers},
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Chat provider unavailable');
  return response.json();
}

async function ollamaChat(messages, format, timeout, tokens) {
  const endpoint = new URL('/api/chat', process.env.WHATSAPP_OLLAMA_URL || 'http://127.0.0.1:11434');
  if (!['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname)) throw new Error('Local Ollama required');
  const result = await postChat(endpoint, {
    model: process.env.WHATSAPP_OLLAMA_MODEL || 'qwen3.5:4b',
    stream: false, think: false, format, options: {temperature:0, num_predict:tokens}, messages,
  }, timeout);
  return format ? JSON.parse(result.message.content) : result.message.content;
}

async function groqChat(messages, format, timeout, tokens, key) {
  const model = process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b';
  const body = {model, messages, temperature:0, max_completion_tokens:tokens};
  if (model.startsWith('openai/gpt-oss-')) {
    body.reasoning_effort = 'low';
    body.include_reasoning = false;
    // GPT-OSS counts reasoning and visible output against the same limit.
    body.max_completion_tokens += 1024;
  }
  if (format?.oneOf) {
    // Groq strict schemas require all properties. Lookup filters are optional.
    body.response_format = {type:'json_object'};
    const operations = format.oneOf.map(choice => choice.properties.operation.const);
    body.messages = [
      {...messages[0], content:messages[0].content +
        ' Return exactly a JSON object with operation (one of ' + operations.join(', ') +
        ') and args (an object of string filters, empty if none).'},
      ...messages.slice(1),
    ];
  } else if (format) {
    body.response_format = {type:'json_schema',json_schema:{name:'notes_result',strict:true,schema:format}};
  }
  const response = await postChat(groqEndpoint, body, timeout, {Authorization:'Bearer ' + key});
  const choice = response.choices?.[0];
  const content = choice?.message?.content;
  if (choice?.finish_reason !== 'stop' || typeof content !== 'string' || !content.trim()) {
    throw new Error('Incomplete Groq response');
  }
  if (!format) return content;
  const value = JSON.parse(content);
  if (format.oneOf) {
    if (typeof value?.operation !== 'string' || !value.args || typeof value.args !== 'object' || Array.isArray(value.args)) {
      throw new Error('Malformed lookup');
    }
  } else if (format.required.some(field => typeof value?.[field] !== 'string')) {
    throw new Error('Malformed notes result');
  }
  return value;
}

// Once a provider fails, finish this message locally, including any reply-writing pass.
export function createWhatsAppChat(replyBy) {
  const key = process.env.GROQ_API_KEY?.trim();
  const provider = process.env.WHATSAPP_AI_PROVIDER?.trim().toLowerCase() || 'groq';
  let useGroq = provider === 'groq' && Boolean(key);
  return async function chat(messages, format, {timeout = 55000, tokens = 220} = {}) {
    const deadline = Math.min(replyBy, Date.now() + timeout);
    if (useGroq) {
      try {
        return await groqChat(messages, format, Math.min(10000, deadline - Date.now()), tokens, key);
      } catch {
        useGroq = false;
      }
    }
    return ollamaChat(messages, format, deadline - Date.now(), tokens);
  };
}
