/**
 * Módulo de armazenamento de anexos no Cloudflare R2 (bucket nra-anexos).
 */

/**
 * Converte DataURL Base64 (ex: data:application/pdf;base64,...) em Uint8Array
 * e salva no bucket R2, retornando a chave e o caminho público/autenticado da API.
 */
export async function salvarBase64NoR2(env, { base64Data, nomeArquivo, tipoMime, pasta = 'tarefas' }) {
  if (!env?.R2_ANEXOS || !base64Data) return null;

  const limpo = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const binario = atob(limpo);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }

  const nomeSeguro = String(nomeArquivo || 'anexo.bin')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');

  const chave = `${pasta}/${Date.now()}_${crypto.randomUUID().slice(0, 8)}_${nomeSeguro}`;

  await env.R2_ANEXOS.put(chave, bytes, {
    httpMetadata: {
      contentType: tipoMime || 'application/octet-stream'
    },
    customMetadata: {
      nomeOriginal: nomeArquivo || nomeSeguro
    }
  });

  return {
    chave,
    url: `/api/arquivos/${encodeURIComponent(chave)}`
  };
}

/**
 * Faz o download/streaming de um arquivo armazenado no Cloudflare R2.
 */
export async function lerArquivoDoR2(env, chaveDecodificada, corsHeaders = {}) {
  if (!env?.R2_ANEXOS) {
    return new Response(JSON.stringify({ erro: 'Bucket R2 não vinculado.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const objeto = await env.R2_ANEXOS.get(chaveDecodificada);
  if (!objeto) {
    return new Response(JSON.stringify({ erro: 'Arquivo não encontrado no R2.' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const headers = new Headers(corsHeaders);
  objeto.writeHttpMetadata(headers);
  headers.set('etag', objeto.httpEtag);
  const nomeOriginal = objeto.customMetadata?.nomeOriginal || chaveDecodificada.split('/').pop();
  headers.set('Content-Disposition', `inline; filename="${nomeOriginal}"`);

  return new Response(objeto.body, { status: 200, headers });
}