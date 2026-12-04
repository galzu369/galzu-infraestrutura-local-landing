const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'formacao.js'), 'utf8');

function page({ ok = true, valid = true, english = false } = {}) {
  const html = fs.readFileSync(path.join(root, english ? 'training.html' : 'formacao.html'), 'utf8');
  const formTag = html.match(/<form\b[^>]+>/)[0];
  const dataset = {};
  for (const [, key, value] of formTag.matchAll(/data-([\w-]+)="([^"]*)"/g)) {
    dataset[key.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
  }
  const callbacks = {}, events = [], requests = [];
  const button = { disabled: false, textContent: '' };
  const status = { textContent: '', focus() {} };
  const form = {
    dataset, action: 'https://api.web3forms.com/submit', elements: { botcheck: { checked: false } }, resets: 0,
    addEventListener(name, callback) { callbacks[name] = callback; },
    querySelector() { return button; }, reportValidity() { return valid; }, reset() { this.resets++; }
  };
  const link = { dataset: { cta: 'checkout', checkout: english ? 'en' : 'pt' }, addEventListener(_, callback) { this.click = callback; } };
  const context = {
    window: { umami: { track: (event, data) => events.push({ event, data }) } },
    document: { getElementById: id => id === 'training-form' ? form : status, querySelectorAll: () => [link] },
    location: { hostname: 'localhost', pathname: english ? '/training.html' : '/formacao.html', search: '?utm_source=test' },
    sessionStorage: { getItem: () => null }, URLSearchParams, AbortController, setTimeout, clearTimeout,
    FormData: class { *[Symbol.iterator]() { yield ['name', 'Test person']; yield ['contacto', 'test@example.invalid']; } },
    fetch: async (url, request) => { requests.push({ url, data: JSON.parse(request.body) }); return { ok, json: async () => ({ success: ok }) }; }
  };
  vm.runInNewContext(source, context);
  return { link, form, button, status, events, requests, submit: () => callbacks.submit({ preventDefault() {} }) };
}

test('each language has its own live payment link and a separate enquiry form', () => {
  for (const [file, link] of [['formacao.html', 'bJe00jbjc2DndEEbwefYY00'], ['training.html', '14A8wPcng5Pz588asafYY01']]) {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    const checkouts = [...html.matchAll(/<a\b[^>]*href="(https:\/\/buy\.stripe\.com\/[^"]+)"[^>]*>/g)];
    assert.equal(checkouts.length, 1);
    assert.equal(checkouts[0][1], `https://buy.stripe.com/${link}`);
    const checkoutAt = html.indexOf(checkouts[0][0]);
    assert.ok(checkoutAt < html.indexOf('<form '), 'payment does not require the enquiry form');
    assert.doesNotMatch(html, /Sem pagamento nesta fase|No payment at this stage|2 a 6|2 to 6/);
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const [, fragment] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(fragment), `missing #${fragment}`);
  }
});

test('opening checkout records intent only, with the correct cohort and no personal data', () => {
  for (const english of [false, true]) {
    const p = page({ english }); p.link.click();
    assert.deepEqual(p.events.map(x => x.event), ['formacao_cta', 'formacao_checkout']);
    assert.equal(p.events[1].data.turma, english ? 'en' : 'pt');
    assert.equal(p.events[1].data.valor_base, 180);
    assert.equal(p.requests.length, 0);
    assert.doesNotMatch(JSON.stringify(p.events), /test@example|Test person/);
  }
});

test('successful enquiry is never counted or described as a verified payment', async () => {
  for (const english of [false, true]) {
    const p = page({ english }); await p.submit();
    assert.equal(p.requests.length, 1);
    assert.equal(p.requests[0].data.tipo_pedido, 'informacoes');
    assert.equal(p.requests[0].data.estado_pagamento, 'nao_verificado');
    assert.equal(p.requests[0].data.utm_source, 'test');
    assert.equal(p.form.resets, 1);
    assert.equal(p.button.disabled, false);
    assert.match(p.status.textContent, english ? /not a payment or a confirmed enrolment/ : /não é um pagamento nem uma inscrição confirmada/);
    assert.equal(p.button.textContent, english ? 'Request information' : 'Pedir informações');
    assert.deepEqual(p.events.map(x => x.event), ['formacao_enviada']);
  }
});

test('failed or invalid enquiry preserves input and does not report success', async () => {
  const failed = page({ ok: false }); await failed.submit();
  assert.equal(failed.form.resets, 0);
  assert.equal(failed.button.disabled, false);
  assert.deepEqual(failed.events.map(x => x.event), ['formacao_falha']);
  const invalid = page({ valid: false }); await invalid.submit();
  assert.equal(invalid.requests.length, 0);
  assert.equal(invalid.form.resets, 0);
});

test('home language switch directs both Academy links to the selected language', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const setLang = html.match(/function setLang\(l\) \{[\s\S]*?\n  \}/)[0];
  const links = [{ href: 'formacao.html' }, { href: 'formacao.html' }];
  const context = { els: [], EN: {}, localStorage: { setItem() {} }, document: {
    documentElement: {}, querySelectorAll: selector => selector.startsWith('a[') ? links : []
  }};
  vm.runInNewContext(setLang + '\nsetLang("en");', context);
  assert.ok(links.every(link => link.href === 'training.html'));
  vm.runInNewContext('setLang("pt");', context);
  assert.ok(links.every(link => link.href === 'formacao.html'));
});
