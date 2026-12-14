export async function orderReference(session) {
  if (typeof session !== 'string' || !/^cs_(?:test|live)_[A-Za-z0-9_]{8,200}$/.test(session)) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session));
  return 'ST-' + Array.from(new Uint8Array(digest).slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
}

export function briefEmail(reference) {
  if (!/^ST-[a-f0-9]{32}$/.test(reference)) throw Error('Referência inválida');
  const subject = 'GALZV Creative Studio · Brief ' + reference;
  const body = 'Referência da encomenda: ' + reference + '\nObjetivo e público:\nMensagem principal:\nLigações para materiais autorizados:\nPara o Premium, inclui os conteúdos e o contacto para a página.';
  return 'mailto:galzuconsult@gmail.com?' + new URLSearchParams({subject, body}).toString().replaceAll('+','%20');
}

export async function noticeText(pack, euros, session) {
  const reference = await orderReference(session);
  if (!reference) throw Error('invalid_session_reference');
  return 'Pacote '+pack+' · '+euros+' EUR.\r\nReferência do brief: '+reference;
}
