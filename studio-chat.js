(() => {
  const chat = document.getElementById('studio-chat');
  if (!chat) return;

  const endpoint = '/api/v1/chat';
  const form = chat.querySelector('form');
  const input = form.elements.message;
  const send = form.querySelector('button');
  const messages = chat.querySelector('[role="log"]');
  const status = chat.querySelector('[role="status"]');
  const labels = {
    en: {
      open: 'Chat with us', message: 'Your message', send: 'Send message',
      placeholder: 'Write a message…', history: 'Messages', visitor: 'You', operator: 'LocalMind Studio',
      waiting: 'Thanks for writing! A team member will join you shortly.',
      sending: 'Sending…', unavailable: 'Couldn’t connect. Try again in a moment.',
      failed: 'Your message couldn’t be sent. Try again.', limited: 'Too many messages. Try again later.'
    },
    ru: {
      open: 'Написать в чат', message: 'Ваше сообщение', send: 'Отправить сообщение',
      placeholder: 'Напишите сообщение…', history: 'Сообщения', visitor: 'Вы', operator: 'LocalMind Studio',
      waiting: 'Спасибо, что написали! Скоро к вам подключится специалист.',
      sending: 'Отправляем…', unavailable: 'Не удалось подключиться. Попробуйте чуть позже.',
      failed: 'Не удалось отправить сообщение. Попробуйте ещё раз.', limited: 'Слишком много сообщений. Попробуйте позже.'
    }
  };
  let language;
  let feedback = '';
  let pending;
  let request;
  let lastRole = '';
  let hasReply = false;
  const transcript = new Map();

  function setStatus(value = lastRole === 'visitor' && !hasReply ? 'waiting' : '') {
    feedback = value;
    const text = language[value] || '';
    if (status.textContent !== text) status.textContent = text;
  }

  function translate() {
    language = labels[document.documentElement.lang] || labels.en;
    for (const item of chat.querySelectorAll('[data-chat-label]')) item.textContent = language[item.dataset.chatLabel];
    input.placeholder = language.placeholder;
    messages.setAttribute('aria-label', language.history);
    setStatus(feedback);
  }

  function createBubble(message) {
    const bubble = document.createElement('p');
    bubble.className = `studio-chat__bubble studio-chat__bubble--${message.role}`;
    const author = document.createElement('span');
    author.className = 'studio-chat__author';
    author.dataset.chatLabel = message.role;
    author.textContent = language[message.role];
    bubble.append(author, document.createTextNode(message.body));
    return bubble;
  }

  function renderMessages(history) {
    const scrollToEnd = !chat.open || messages.scrollHeight - messages.scrollTop - messages.clientHeight < 36;
    const ids = new Set(history.map(message => message.id));
    for (const [id, bubble] of transcript) {
      if (ids.has(id)) continue;
      bubble.remove();
      transcript.delete(id);
    }
    let next = null;
    for (const message of history.slice().reverse()) {
      if (!transcript.has(message.id)) {
        const bubble = createBubble(message);
        transcript.set(message.id, bubble);
        messages.insertBefore(bubble, next);
      }
      next = transcript.get(message.id);
    }
    messages.hidden = !history.length;
    lastRole = history.at(-1)?.role || '';
    hasReply = history.some(message => message.role === 'operator');
    if (scrollToEnd) messages.scrollTop = messages.scrollHeight;
  }

  async function api(options) {
    const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(8000), ...options });
    const data = await response.json();
    if (!response.ok) {
      throw Object.assign(new Error('Chat unavailable'), { code: data.error, status: response.status });
    }
    return data;
  }

  async function refresh() {
    if (!request) request = api().then(data => {
      if (!data.enabled) return false;
      chat.hidden = false;
      renderMessages(data.messages);
      return true;
    }).finally(() => { request = null; });
    return request;
  }

  async function refreshOpenChat() {
    try {
      if (await refresh()) {
        if (feedback === 'unavailable' || feedback === 'waiting' || !feedback) setStatus();
      } else {
        setStatus('unavailable');
      }
    } catch {
      if (!feedback || feedback === 'waiting') setStatus('unavailable');
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || send.disabled) return;
    if (pending?.text !== text) pending = { requestId: crypto.randomUUID(), text };
    send.disabled = true;
    input.readOnly = true;
    setStatus('sending');
    try {
      await api({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pending) });
      input.value = '';
      pending = null;
      // Read the transcript in order, including replies received before this send completed.
      lastRole = 'visitor';
      setStatus();
      if (request) await request.catch(() => {});
      await refreshOpenChat();
    } catch (err) {
      if (err.code === 'CHAT_SESSION') await refresh().catch(() => {});
      setStatus(err.status === 429 ? 'limited' : 'failed');
    } finally {
      send.disabled = false;
      input.readOnly = false;
      input.focus();
    }
  });

  translate();
  new MutationObserver(translate).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  chat.addEventListener('toggle', () => {
    if (chat.open) {
      window.SiteServices?.track('chat_open');
      messages.scrollTop = messages.scrollHeight;
      refreshOpenChat();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && chat.open) refreshOpenChat();
  });
  refresh().catch(() => {});
  setInterval(() => {
    if (chat.open && !document.hidden && !send.disabled) refreshOpenChat();
  }, 3000);
})();
