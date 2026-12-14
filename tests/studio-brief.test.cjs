const test = require('node:test');
const assert = require('node:assert/strict');

test('Duas encomendas Start produzem briefs identificáveis sem revelar a sessão', async () => {
  const {orderReference, briefEmail} = await import('../assets/studio/order-reference.mjs');
  const sessions = ['cs_test_local_1412_Start','cs_test_studio_start_fixture'];
  const refs = await Promise.all(sessions.map(orderReference));
  assert.notEqual(refs[0], refs[1]);
  for (const [i, ref] of refs.entries()) {
    assert.equal(await orderReference(sessions[i]), ref);
    const draft = new URL(briefEmail(ref));
    assert.equal(draft.pathname, 'galzuconsult@gmail.com');
    assert.ok(draft.searchParams.get('subject').includes(ref));
    assert.ok(draft.searchParams.get('body').includes(ref));
    assert.ok(!draft.href.includes(sessions[i]));
  }
  for (const invalid of [undefined,'cs_other_example123','{CHECKOUT_SESSION_ID}','cs_test_']) {
    assert.equal(await orderReference(invalid),null);
  }
});

test('Referência live sintética no brief e no texto do aviso', async () => {
  const {orderReference, briefEmail} = await import('../assets/studio/order-reference.mjs');
  const session = 'cs_live_syntheticExample123';
  const ref = await orderReference(session);
  assert.match(ref, /^ST-[a-f0-9]{32}$/);
  assert.ok(new URL(briefEmail(ref)).searchParams.get('subject').includes(ref));
  assert.notEqual(ref, await orderReference(session.replace('live', 'test')));
  const {noticeText} = await import('../assets/studio/order-reference.mjs');
  const notice = await noticeText('Start', 69, session);
  assert.ok(notice.includes(ref));
  assert.ok(!notice.includes(session));
});

test('O aviso Premium sandbox e o brief usam a mesma referência', async () => {
  const {orderReference, briefEmail, noticeText} = await import('../assets/studio/order-reference.mjs');
  const session = 'cs_test_syntheticPremium123';
  const reference = await orderReference(session);
  assert.match(reference, /^ST-[a-f0-9]{32}$/);
  const notice = await noticeText('Premium', 249, session);
  const subject = new URL(briefEmail(reference)).searchParams.get('subject');
  assert.ok(subject.includes(reference));
  assert.ok(notice.includes(reference));
  assert.ok(!notice.includes(session));
});
