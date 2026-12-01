import bcrypt from 'bcryptjs';
import { query } from './db.js';

const encoder = new TextEncoder();

function base64UrlEncode(data) {
  const bytes = typeof data === 'string' ? encoder.encode(data) : new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecodeToString(b64url) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  return atob(padded);
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function gerarTokenJWT(payload, secret, expiresInSeconds = 43200) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const agora = Math.floor(Date.now() / 1000);
  const corpo = { ...payload, iat: agora, exp: agora + expiresInSeconds };

  const parte1 = base64UrlEncode(JSON.stringify(header));
  const parte2 = base64UrlEncode(JSON.stringify(corpo));
  const dadosAssinar = `${parte1}.${parte2}`;

  const key = await importHmacKey(secret);
  const assinatura = await crypto.subtle.sign('HMAC', key, encoder.encode(dadosAssinar));
  return `${dadosAssinar}.${base64UrlEncode(assinatura)}`;
}

export async function verificarTokenJWT(token, secret) {
  const partes = String(token || '').split('.');
  if (partes.length !== 3) return null;

  const [parte1, parte2, parte3] = partes;
  const key = await importHmacKey(secret);

  const b64 = parte3.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const sigBin = atob(padded);
  const sigBytes = new Uint8Array(sigBin.length);
  for (let i = 0; i < sigBin.length; i++) sigBytes[i] = sigBin.charCodeAt(i);

  const valido = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    encoder.encode(`${parte1}.${parte2}`)
  );
  if (!valido) return null;

  const payload = JSON.parse(base64UrlDecodeToString(parte2));
  if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) {
    return null;
  }
  return payload;
}

export async function gerarHashSenha(senha) {
  return bcrypt.hash(senha, 10);
}

export async function conferirSenha(senha, hashArmazenado) {
  return bcrypt.compare(senha, hashArmazenado);
}

export async function autenticarRequisicao(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { erro: 'Token de autenticação não informado.', status: 401 };
  }

  const token = authHeader.slice(7).trim();
  const payload = await verificarTokenJWT(token, env.JWT_SECRET);
  if (!payload?.id) {
    return { erro: 'Sessão expirada ou token inválido.', status: 401 };
  }

  const { rows } = await query(
    env,
    'SELECT id, nome, email, cargo, perfil, ativo FROM usuarios WHERE id = $1',
    [payload.id]
  );

  if (rows.length === 0 || !rows[0].ativo) {
    return { erro: 'Usuário inativo ou não autorizado.', status: 401 };
  }

  return { usuario: rows[0] };
}