(() => {
  'use strict';
  const track = (event, data = {}) => { try { window.umami?.track(event, data); } catch {} };
  if (['galzu.pro', 'www.galzu.pro'].includes(location.hostname)) {
    const script = document.createElement('script');
    script.defer = true; script.src = 'https://cloud.umami.is/script.js';
    script.dataset.websiteId = '4956f3eb-0750-4e2a-9772-d872b0e5483f';
    script.dataset.domains = 'galzu.pro,www.galzu.pro'; script.dataset.doNotTrack = 'true';
    document.head.appendChild(script);
  }
  const form = document.getElementById('training-form');
  const curso = form.dataset.curso || 'iniciante';
  const t = {
    sending: form.dataset.msgSending || 'A enviar o teu pedido…',
    btnSending: form.dataset.btnSending || 'A enviar…',
    btnLabel: form.dataset.btnLabel || 'Pedir informações',
    ok: form.dataset.msgOk || 'Pedido recebido. Entraremos em contacto sobre a formação e a tua preferência de horário. Este pedido não é um pagamento nem uma inscrição confirmada. Se já pagaste pela Stripe, não precisas de pagar novamente.',
    fail: form.dataset.msgFail || 'Não conseguimos confirmar o envio. Os teus dados continuam no formulário. Tenta novamente ou escreve para galzuconsult@gmail.com. Se houve uma falha de ligação, o pedido pode já ter chegado.'
  };
  document.querySelectorAll('[data-cta]').forEach(link => link.addEventListener('click', () => {
    const data = { posicao: link.dataset.cta, curso, idioma: form.dataset.idioma };
    track('formacao_cta', data);
    // Opening Stripe is checkout intent, never proof of payment or enrolment.
    if (link.dataset.checkout) track('formacao_checkout', { ...data, turma: link.dataset.checkout, valor_base: 180, moeda_base: 'EUR' });
  }));
  const status = document.getElementById('form-status');
  const button = form.querySelector('button[type=submit]');
  let sending = false;
  form.addEventListener('focusin', () => track('formacao_inicio', { curso }), { once: true });
  form.addEventListener('invalid', () => track('formacao_validacao'), true);
  const campaign = {};
  const query = new URLSearchParams(location.search);
  let previous = {};
  try { previous = JSON.parse(sessionStorage.getItem('galzu-origem') || '{}') || {}; } catch {}
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) {
    const value = query.get(key) || previous[key];
    if (typeof value === 'string' && value) campaign[key] = value.slice(0, 150);
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || !form.reportValidity() || form.elements.botcheck.checked) return;
    sending = true; button.disabled = true; button.textContent = t.btnSending; status.textContent = t.sending;
    const data = Object.fromEntries(new FormData(form));
    const contacto = String(data.contacto || '').trim();
    if (contacto.includes('@')) { data.email = contacto; data.replyto = contacto; } else { data.telefone = contacto; }
    data.consentimento = 'Aceitou contacto sobre esta edição ao enviar (aviso no formulário)';
    Object.assign(data, campaign, { origem: 'galzu.pro' + location.pathname, tipo_pedido: 'informacoes', estado_pagamento: 'nao_verificado' });
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 15000);
    try {
      const response = await fetch(form.action, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data), signal: abort.signal });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error('submission_failed');
      form.reset();
      status.textContent = t.ok;
      track('formacao_enviada', { curso, tipo: 'informacoes' });
    } catch {
      status.textContent = t.fail;
      track('formacao_falha', { curso });
    } finally {
      clearTimeout(timer); sending = false; button.disabled = false; button.textContent = t.btnLabel; status.focus();
    }
  });
})();
