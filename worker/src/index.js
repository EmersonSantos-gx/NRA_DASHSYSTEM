import { query } from './db.js';
import {
  autenticarRequisicao,
  conferirSenha,
  gerarHashSenha,
  gerarTokenJWT
} from './auth.js';
import { lerArquivoDoR2, salvarBase64NoR2 } from './storage.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8'
    }
  });
}

async function lerBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

/**
 * Enfileira evento assíncrono na Cloudflare Queue (gxbank) sem bloquear a resposta HTTP.
 */
async function publicarEventoFila(env, ctx, evento) {
  if (!env?.NRA_QUEUE) return;
  const envio = env.NRA_QUEUE.send({
    ...evento,
    timestamp: new Date().toISOString()
  }).catch((err) => console.error('Falha ao publicar na Queue:', err));

  if (ctx?.waitUntil) {
    ctx.waitUntil(envio);
  }
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const method = request.method;

    try {
      // =====================================================================
      // 1. HEALTH CHECK (PÚBLICO — / ou /api/health)
      // =====================================================================
      if (method === 'GET' && (path === '/' || path === '/api/health' || path === '/health')) {
        return json({
          status: 'ok',
          servico: 'NRA API (Cloudflare Workers)',
          infra: ['Workers', 'R2 Storage', 'Queues (gxbank)', 'Neon PostgreSQL']
        });
      }

      if (method === 'GET' && (path === '/favicon.ico' || path.startsWith('/.well-known/'))) {
        return new Response(null, { status: 204 });
      }

      // =====================================================================
      // 2. DOWNLOAD DE ARQUIVOS DO CLOUDFLARE R2
      // =====================================================================
      if (method === 'GET' && path.startsWith('/api/arquivos/')) {
        const chave = decodeURIComponent(path.slice('/api/arquivos/'.length));
        return lerArquivoDoR2(env, chave, CORS_HEADERS);
      }

      // =====================================================================
      // 3. AUTENTICAÇÃO (/api/auth)
      // =====================================================================
      if (method === 'POST' && path === '/api/auth/login') {
        const { email, senha } = await lerBody(request);
        if (!email || !senha) {
          return json({ erro: 'Informe e-mail e senha.' }, 400);
        }

        const { rows } = await query(
          env,
          'SELECT id, nome, email, senha_hash, cargo, perfil, ativo FROM usuarios WHERE LOWER(email) = LOWER($1)',
          [email.trim()]
        );

        if (rows.length === 0) {
          return json({ erro: 'Credenciais inválidas.' }, 401);
        }

        const usuario = rows[0];
        if (!usuario.ativo) {
          return json({ erro: 'Usuário desativado. Contate a coordenação.' }, 403);
        }

        const senhaOk = await conferirSenha(senha, usuario.senha_hash);
        if (!senhaOk) {
          return json({ erro: 'Credenciais inválidas.' }, 401);
        }

        const token = await gerarTokenJWT(
          { id: usuario.id, perfil: usuario.perfil },
          env.JWT_SECRET
        );

        await publicarEventoFila(env, ctx, {
          tipo: 'LOGIN_REALIZADO',
          usuario_id: usuario.id,
          usuario_nome: usuario.nome
        });

        return json({
          token,
          usuario: {
            id: usuario.id,
            nome: usuario.nome,
            email: usuario.email,
            cargo: usuario.cargo,
            perfil: usuario.perfil,
            ativo: usuario.ativo
          }
        });
      }

      // Middleware de autenticação para todas as demais rotas /api/*
      const auth = await autenticarRequisicao(request, env);
      if (auth.erro) {
        return json({ erro: auth.erro }, auth.status);
      }
      const usuario = auth.usuario;
      const isAdmin = usuario.perfil === 'ADMIN';

      if (method === 'GET' && path === '/api/auth/me') {
        return json({ usuario });
      }

      // =====================================================================
      // 4. USUÁRIOS (/api/usuarios)
      // =====================================================================
      if (method === 'GET' && path === '/api/usuarios') {
        const { rows } = await query(
          env,
          'SELECT id, nome, email, cargo, perfil, ativo, criado_em FROM usuarios ORDER BY nome ASC'
        );
        return json(rows);
      }

      if (method === 'POST' && path === '/api/usuarios') {
        if (!isAdmin) return json({ erro: 'Acesso restrito à coordenação.' }, 403);
        const { nome, email, senha, cargo, perfil } = await lerBody(request);
        if (!nome?.trim() || !email?.trim() || !senha) {
          return json({ erro: 'Nome, e-mail e senha são obrigatórios.' }, 400);
        }

        const perfilValido = ['ADMIN', 'OPERADOR', 'SOLICITANTE'].includes(perfil)
          ? perfil
          : 'OPERADOR';
        const senhaHash = await gerarHashSenha(senha);

        const { rows } = await query(
          env,
          `INSERT INTO usuarios (nome, email, senha_hash, cargo, perfil, ativo)
           VALUES ($1, $2, $3, $4, $5, TRUE)
           RETURNING id, nome, email, cargo, perfil, ativo, criado_em`,
          [
            nome.trim(),
            email.trim().toLowerCase(),
            senhaHash,
            cargo?.trim() || 'Técnico em Regulação',
            perfilValido
          ]
        );
        return json(rows[0], 201);
      }

      const matchUsrStatus = path.match(/^\/api\/usuarios\/([^/]+)\/status$/);
      if (method === 'PATCH' && matchUsrStatus) {
        if (!isAdmin) return json({ erro: 'Acesso restrito à coordenação.' }, 403);
        const { rows } = await query(
          env,
          'UPDATE usuarios SET ativo = NOT ativo WHERE id = $1 RETURNING id, nome, email, cargo, perfil, ativo',
          [matchUsrStatus[1]]
        );
        if (rows.length === 0) return json({ erro: 'Usuário não encontrado.' }, 404);
        return json(rows[0]);
      }

      const matchUsrSenha = path.match(/^\/api\/usuarios\/([^/]+)\/senha$/);
      if (method === 'PATCH' && matchUsrSenha) {
        if (!isAdmin) return json({ erro: 'Acesso restrito à coordenação.' }, 403);
        const { nova_senha } = await lerBody(request);
        if (!nova_senha || nova_senha.length < 4) {
          return json({ erro: 'Informe uma nova senha com no mínimo 4 caracteres.' }, 400);
        }
        const hash = await gerarHashSenha(nova_senha);
        await query(env, 'UPDATE usuarios SET senha_hash = $1 WHERE id = $2', [
          hash,
          matchUsrSenha[1]
        ]);
        return json({ ok: true });
      }

      // =====================================================================
      // 5. PROCEDIMENTOS (/api/procedimentos)
      // =====================================================================
      if (method === 'GET' && path === '/api/procedimentos') {
        await query(
          env,
          `ALTER TABLE procedimentos
             ADD COLUMN IF NOT EXISTS bloco_atendimento VARCHAR(40)`
        );

        const { rows } = await query(
          env,
          `SELECT
             pr.id, pr.nome, pr.codigo_sigtap, pr.especialidade, pr.bloco_atendimento,
             pr.ativo, pr.criado_em,
             COUNT(a.id)::int AS total_pacientes
           FROM procedimentos pr
           LEFT JOIN acompanhamentos a ON a.procedimento_id = pr.id
           GROUP BY pr.id
           ORDER BY pr.nome ASC`
        );
        return json(rows);
      }

      if (method === 'POST' && path === '/api/procedimentos') {
        await query(
          env,
          `ALTER TABLE procedimentos
             ADD COLUMN IF NOT EXISTS bloco_atendimento VARCHAR(40)`
        );

        const { nome, codigo_sigtap, especialidade, nome_profissional, bloco_atendimento } =
          await lerBody(request);
        const profissional = String(nome_profissional || especialidade || '').trim();

        if (!nome?.trim() || !profissional) {
          return json({ erro: 'Nome do procedimento e Nome do Profissional são obrigatórios.' }, 400);
        }

        const { rows } = await query(
          env,
          `INSERT INTO procedimentos (nome, codigo_sigtap, especialidade, bloco_atendimento, ativo)
           VALUES ($1, $2, $3, $4, TRUE)
           RETURNING *`,
          [
            nome.trim(),
            codigo_sigtap?.trim() || '00.00.00.000-0',
            profissional,
            bloco_atendimento?.trim() || null
          ]
        );
        return json(rows[0], 201);
      }

      const matchProcStatus = path.match(/^\/api\/procedimentos\/([^/]+)\/status$/);
      if (method === 'PATCH' && matchProcStatus) {
        const { rows } = await query(
          env,
          'UPDATE procedimentos SET ativo = NOT ativo WHERE id = $1 RETURNING *',
          [matchProcStatus[1]]
        );
        if (rows.length === 0) return json({ erro: 'Procedimento não encontrado.' }, 404);
        return json(rows[0]);
      }

      const matchProcId = path.match(/^\/api\/procedimentos\/([^/]+)$/);
      if (method === 'DELETE' && matchProcId) {
        const procId = matchProcId[1];
        const vincRes = await query(
          env,
          'SELECT COUNT(*)::int AS total FROM acompanhamentos WHERE procedimento_id = $1',
          [procId]
        );

        if ((vincRes.rows[0]?.total || 0) > 0) {
          return json(
            {
              erro: 'Não é possível excluir: existem pacientes vinculados a este procedimento. Desative-o para manter o histórico.'
            },
            400
          );
        }

        await query(env, 'UPDATE agendas SET procedimento_id = NULL WHERE procedimento_id = $1', [
          procId
        ]);
        const { rows } = await query(
          env,
          'DELETE FROM procedimentos WHERE id = $1 RETURNING id',
          [procId]
        );
        if (rows.length === 0) return json({ erro: 'Procedimento não encontrado.' }, 404);
        return json({ ok: true });
      }

      // =====================================================================
      // 6. ACOMPANHAMENTOS CLÍNICOS (/api/acompanhamentos)
      // =====================================================================
      if (method === 'GET' && path === '/api/acompanhamentos') {
        const { rows } = await query(
          env,
          `SELECT
             a.*,
             TO_CHAR(a.data_agendamento, 'YYYY-MM-DD') AS data_agendamento,
             p.nome_completo AS nome_paciente,
             p.cns, p.cpf, p.nome_mae, p.nome_responsavel,
             TO_CHAR(p.data_nascimento, 'YYYY-MM-DD') AS data_nascimento,
             p.telefone,
             pr.nome AS procedimento_nome,
             pr.codigo_sigtap,
             pr.especialidade
           FROM acompanhamentos a
           JOIN pacientes p ON p.id = a.paciente_id
           JOIN procedimentos pr ON pr.id = a.procedimento_id
           ORDER BY a.criado_em DESC`
        );
        return json(rows);
      }

      if (method === 'POST' && path === '/api/acompanhamentos') {
        const body = await lerBody(request);
        const cnsLimpo = String(body.cns || '').replace(/\D/g, '') || null;
        const cpfLimpo = String(body.cpf || '').replace(/\D/g, '') || null;

        if (!body.nome_completo?.trim() || !body.data_nascimento || !body.procedimento_id) {
          return json({ erro: 'Nome, data de nascimento e procedimento são obrigatórios.' }, 400);
        }
        if (!cnsLimpo && !cpfLimpo) {
          return json({ erro: 'Informe o CNS ou o CPF do paciente.' }, 400);
        }

        let pacienteId = null;
        if (cnsLimpo) {
          const ex = await query(env, 'SELECT id FROM pacientes WHERE cns = $1', [cnsLimpo]);
          if (ex.rows.length > 0) pacienteId = ex.rows[0].id;
        }
        if (!pacienteId && cpfLimpo) {
          const ex = await query(env, 'SELECT id FROM pacientes WHERE cpf = $1', [cpfLimpo]);
          if (ex.rows.length > 0) pacienteId = ex.rows[0].id;
        }

        if (pacienteId) {
          await query(
            env,
            `UPDATE pacientes
             SET nome_completo = $1,
                 cns = COALESCE($2, cns),
                 cpf = COALESCE($3, cpf),
                 nome_mae = COALESCE($4, nome_mae),
                 nome_responsavel = COALESCE($5, nome_responsavel),
                 data_nascimento = $6,
                 telefone = COALESCE($7, telefone),
                 atualizado_em = NOW()
             WHERE id = $8`,
            [
              body.nome_completo.trim(),
              cnsLimpo,
              cpfLimpo,
              body.nome_mae?.trim() || null,
              body.nome_responsavel?.trim() || null,
              body.data_nascimento,
              body.telefone?.trim() || null,
              pacienteId
            ]
          );
        } else {
          const ins = await query(
            env,
            `INSERT INTO pacientes (cns, cpf, nome_completo, nome_mae, nome_responsavel, data_nascimento, telefone)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING id`,
            [
              cnsLimpo,
              cpfLimpo,
              body.nome_completo.trim(),
              body.nome_mae?.trim() || null,
              body.nome_responsavel?.trim() || null,
              body.data_nascimento,
              body.telefone?.trim() || null
            ]
          );
          pacienteId = ins.rows[0].id;
        }

        const { rows } = await query(
          env,
          `INSERT INTO acompanhamentos
             (paciente_id, procedimento_id, status, prioridade, observacoes)
           VALUES ($1, $2, 'NOVO', $3, $4)
           RETURNING *`,
          [
            pacienteId,
            body.procedimento_id,
            body.prioridade || 'NORMAL',
            body.observacoes?.trim() || null
          ]
        );

        await publicarEventoFila(env, ctx, {
          tipo: 'AUDITORIA_ACOMPANHAMENTO',
          acompanhamento_id: rows[0].id,
          usuario_id: usuario.id,
          usuario_nome: usuario.nome,
          status_anterior: null,
          status_novo: 'NOVO',
          observacao: 'Paciente incluído na fila de regulação.'
        });

        return json(rows[0], 201);
      }

      const matchAcompAuditoria = path.match(/^\/api\/acompanhamentos\/([^/]+)\/auditoria$/);
      if (method === 'GET' && matchAcompAuditoria) {
        const { rows } = await query(
          env,
          'SELECT * FROM historico_auditoria WHERE acompanhamento_id = $1 ORDER BY data_hora DESC',
          [matchAcompAuditoria[1]]
        );
        return json(rows);
      }

      const matchAcompAviso = path.match(/^\/api\/acompanhamentos\/([^/]+)\/aviso$/);
      if (method === 'PATCH' && matchAcompAviso) {
        const { rows } = await query(
          env,
          `UPDATE acompanhamentos
           SET aviso_confirmado = NOT aviso_confirmado, atualizado_em = NOW()
           WHERE id = $1
           RETURNING *`,
          [matchAcompAviso[1]]
        );
        if (rows.length === 0) return json({ erro: 'Registro não encontrado.' }, 404);
        return json(rows[0]);
      }

      const matchAcompStatus = path.match(/^\/api\/acompanhamentos\/([^/]+)\/status$/);
      if (method === 'PATCH' && matchAcompStatus) {
        const id = matchAcompStatus[1];
        const body = await lerBody(request);
        const atualRes = await query(env, 'SELECT * FROM acompanhamentos WHERE id = $1', [id]);
        if (atualRes.rows.length === 0) return json({ erro: 'Acompanhamento não encontrado.' }, 404);
        const atual = atualRes.rows[0];
        const destino = String(body.status_destino || '').trim();

        const { rows } = await query(
          env,
          `UPDATE acompanhamentos
           SET status = $1::text,
               motivo_pendencia = CASE WHEN $1::text = 'PENDENTE' THEN $2 ELSE motivo_pendencia END,
               motivo_falta = CASE WHEN $1::text = 'FALTOU' THEN $3 ELSE motivo_falta END,
               total_faltas = CASE WHEN $1::text = 'FALTOU' THEN total_faltas + 1 ELSE total_faltas END,
               data_agendamento = CASE WHEN $1::text = 'MARCADO' THEN COALESCE($4::date, data_agendamento) ELSE data_agendamento END,
               hora_agendamento = CASE WHEN $1::text = 'MARCADO' THEN COALESCE($5, hora_agendamento) ELSE hora_agendamento END,
               local_agendamento = CASE WHEN $1::text = 'MARCADO' THEN COALESCE($6, local_agendamento) ELSE local_agendamento END,
               atualizado_em = NOW()
           WHERE id = $7
           RETURNING *`,
          [
            destino,
            body.motivo_pendencia || null,
            body.motivo_falta || null,
            body.data_agendamento || null,
            body.hora_agendamento || null,
            body.local_agendamento || null,
            id
          ]
        );

        await publicarEventoFila(env, ctx, {
          tipo: 'AUDITORIA_ACOMPANHAMENTO',
          acompanhamento_id: id,
          usuario_id: usuario.id,
          usuario_nome: usuario.nome,
          status_anterior: atual.status,
          status_novo: destino,
          observacao:
            body.observacao ||
            body.motivo_pendencia ||
            body.motivo_falta ||
            `Status alterado para ${destino}.`
        });

        return json(rows[0]);
      }

      const matchAcompId = path.match(/^\/api\/acompanhamentos\/([^/]+)$/);
      if (method === 'PUT' && matchAcompId) {
        const id = matchAcompId[1];
        const body = await lerBody(request);
        const atualRes = await query(env, 'SELECT * FROM acompanhamentos WHERE id = $1', [id]);
        if (atualRes.rows.length === 0) return json({ erro: 'Acompanhamento não encontrado.' }, 404);
        const atual = atualRes.rows[0];

        await query(
          env,
          `UPDATE pacientes
           SET cns = COALESCE($1, cns),
               cpf = CASE WHEN $2 = TRUE AND $1 IS NOT NULL THEN NULL ELSE cpf END,
               telefone = COALESCE($3, telefone),
               nome_responsavel = COALESCE($4, nome_responsavel),
               atualizado_em = NOW()
           WHERE id = $5`,
          [
            body.cns || null,
            Boolean(body.remover_cpf),
            body.telefone ?? null,
            body.nome_responsavel ?? null,
            atual.paciente_id
          ]
        );

        const { rows } = await query(
          env,
          `UPDATE acompanhamentos
           SET prioridade = COALESCE($1, prioridade),
               observacoes = COALESCE($2, observacoes),
               atualizado_em = NOW()
           WHERE id = $3
           RETURNING *`,
          [body.prioridade || null, body.observacoes ?? null, id]
        );

        await publicarEventoFila(env, ctx, {
          tipo: 'AUDITORIA_ACOMPANHAMENTO',
          acompanhamento_id: id,
          usuario_id: usuario.id,
          usuario_nome: usuario.nome,
          status_anterior: atual.status,
          status_novo: atual.status,
          observacao: 'Dados cadastrais do paciente atualizados.'
        });

        return json(rows[0]);
      }

      if (method === 'DELETE' && matchAcompId) {
        if (!isAdmin) {
          return json({ erro: 'Apenas a Coordenação pode excluir registros de pacientes.' }, 403);
        }
        const id = matchAcompId[1];
        const atualRes = await query(
          env,
          'SELECT id FROM acompanhamentos WHERE id = $1',
          [id]
        );
        if (atualRes.rows.length === 0) {
          return json({ erro: 'Registro de paciente não encontrado.' }, 404);
        }

        await query(env, 'DELETE FROM agenda_pacientes WHERE acompanhamento_id = $1', [id]);
        await query(env, 'DELETE FROM historico_auditoria WHERE acompanhamento_id = $1', [id]);
        await query(env, 'DELETE FROM acompanhamentos WHERE id = $1', [id]);

        return json({ ok: true });
      }

      // =====================================================================
      // 7. AGENDAS (/api/agendas)
      // =====================================================================
      if (method === 'GET' && path === '/api/agendas') {
        const { rows } = await query(
          env,
          `SELECT
             ag.*,
             TO_CHAR(ag.data_atendimento, 'YYYY-MM-DD') AS data_atendimento,
             pr.nome AS procedimento_nome,
             pr.especialidade
           FROM agendas ag
           LEFT JOIN procedimentos pr ON pr.id = ag.procedimento_id
           ORDER BY ag.data_atendimento ASC, ag.hora_inicio ASC`
        );

        for (const ag of rows) {
          const pacs = await query(
            env,
            `SELECT
               ap.id AS slot_id, ap.id AS alocacao_id, ap.horario_slot, ap.aviso_enviado, ap.aviso_enviado_em,
               a.id AS acompanhamento_id, a.status, a.prioridade,
               p.nome_completo AS nome_paciente, p.cns, p.cpf, p.telefone,
               TO_CHAR(p.data_nascimento, 'YYYY-MM-DD') AS data_nascimento,
               p.nome_responsavel
             FROM agenda_pacientes ap
             JOIN acompanhamentos a ON a.id = ap.acompanhamento_id
             JOIN pacientes p ON p.id = a.paciente_id
             WHERE ap.agenda_id = $1
             ORDER BY ap.horario_slot ASC, ap.criado_em ASC`,
            [ag.id]
          );
          ag.pacientes = pacs.rows;
          ag.vagas_ocupadas = pacs.rows.length;
        }

        return json(rows);
      }

      if (method === 'POST' && path === '/api/agendas') {
        const body = await lerBody(request);
        const { rows } = await query(
          env,
          `INSERT INTO agendas
             (profissional_nome, procedimento_id, data_atendimento, hora_inicio, local_atendimento, limite_vagas, observacoes, criado_por)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING *`,
          [
            body.profissional_nome,
            body.procedimento_id || null,
            body.data_atendimento,
            body.hora_inicio,
            body.local_atendimento || 'PAM Salgadinho Sede',
            Number(body.limite_vagas) || 10,
            body.observacoes || null,
            usuario.id
          ]
        );
        return json(rows[0], 201);
      }

      const matchAgendaAlocar = path.match(/^\/api\/agendas\/([^/]+)\/(alocar|pacientes)$/);
      if (method === 'POST' && matchAgendaAlocar) {
        const agendaId = matchAgendaAlocar[1];
        const { acompanhamento_id, horario_slot } = await lerBody(request);
        if (!acompanhamento_id) {
          return json({ erro: 'Informe o acompanhamento do paciente.' }, 400);
        }

        const agRes = await query(env, 'SELECT * FROM agendas WHERE id = $1', [agendaId]);
        if (agRes.rows.length === 0) return json({ erro: 'Agenda não encontrada.' }, 404);
        const ag = agRes.rows[0];

        const ocupRes = await query(
          env,
          'SELECT COUNT(*)::int AS total FROM agenda_pacientes WHERE agenda_id = $1',
          [agendaId]
        );
        if (ocupRes.rows[0].total >= Number(ag.limite_vagas || 10)) {
          return json({ erro: 'Esta agenda já atingiu o limite máximo de vagas.' }, 400);
        }

        await query(
          env,
          `INSERT INTO agenda_pacientes (agenda_id, acompanhamento_id, horario_slot)
           VALUES ($1, $2, $3)
           ON CONFLICT (agenda_id, acompanhamento_id) DO NOTHING`,
          [agendaId, acompanhamento_id, horario_slot || ag.hora_inicio]
        );

        await query(
          env,
          `UPDATE acompanhamentos
           SET status = 'MARCADO',
               data_agendamento = $1,
               hora_agendamento = $2,
               local_agendamento = $3,
               atualizado_em = NOW()
           WHERE id = $4`,
          [ag.data_atendimento, horario_slot || ag.hora_inicio, ag.local_atendimento, acompanhamento_id]
        );

        await publicarEventoFila(env, ctx, {
          tipo: 'AUDITORIA_ACOMPANHAMENTO',
          acompanhamento_id,
          usuario_id: usuario.id,
          usuario_nome: usuario.nome,
          status_anterior: 'NOVO',
          status_novo: 'MARCADO',
          observacao: `Paciente alocado na agenda de ${ag.profissional_nome} (${ag.local_atendimento}).`
        });

        return json({ ok: true }, 201);
      }

      const matchAgendaAviso =
        path.match(/^\/api\/agendas\/[^/]+\/pacientes\/([^/]+)\/aviso$/) ||
        path.match(/^\/api\/agendas\/alocacoes\/([^/]+)\/aviso$/);
      if (method === 'PATCH' && matchAgendaAviso) {
        const alvoId = matchAgendaAviso[1];
        const { rows } = await query(
          env,
          `UPDATE agenda_pacientes
           SET aviso_enviado = NOT aviso_enviado,
               aviso_enviado_em = CASE WHEN NOT aviso_enviado THEN NOW() ELSE NULL END
           WHERE id = $1 OR acompanhamento_id = $1
           RETURNING *`,
          [alvoId]
        );
        if (rows.length === 0) return json({ erro: 'Alocação não encontrada.' }, 404);
        await query(
          env,
          `UPDATE acompanhamentos
           SET aviso_confirmado = $1, atualizado_em = NOW()
           WHERE id = $2`,
          [rows[0].aviso_enviado, rows[0].acompanhamento_id]
        );
        return json(rows[0]);
      }

      const matchAgendaRemoverPac =
        path.match(/^\/api\/agendas\/([^/]+)\/pacientes\/([^/]+)$/) ||
        path.match(/^\/api\/agendas\/(alocacoes)\/([^/]+)$/);
      if (method === 'DELETE' && matchAgendaRemoverPac) {
        const [, agendaId, alvoId] = matchAgendaRemoverPac;
        const sqlDel =
          agendaId === 'alocacoes'
            ? 'DELETE FROM agenda_pacientes WHERE id = $1 RETURNING *'
            : 'DELETE FROM agenda_pacientes WHERE agenda_id = $1 AND (id = $2 OR acompanhamento_id = $2) RETURNING *';
        const paramsDel = agendaId === 'alocacoes' ? [alvoId] : [agendaId, alvoId];
        const { rows } = await query(env, sqlDel, paramsDel);
        if (rows.length === 0) return json({ erro: 'Alocação não encontrada.' }, 404);
        return json({ ok: true, removido: rows[0] });
      }

      const matchAgendaId = path.match(/^\/api\/agendas\/([^/]+)$/);
      if (method === 'DELETE' && matchAgendaId) {
        const agendaId = matchAgendaId[1];
        await query(env, 'DELETE FROM agenda_pacientes WHERE agenda_id = $1', [agendaId]);
        const { rows } = await query(env, 'DELETE FROM agendas WHERE id = $1 RETURNING id', [agendaId]);
        if (rows.length === 0) return json({ erro: 'Agenda não encontrada.' }, 404);
        return json({ ok: true });
      }

      // =====================================================================
      // 8. FLUXO DE DEMANDAS (/api/demandas)
      // =====================================================================
      if (method === 'GET' && path === '/api/demandas') {
        const filtroSql =
          usuario.perfil === 'SOLICITANTE'
            ? 'WHERE d.solicitante_id = $1'
            : usuario.perfil === 'OPERADOR'
              ? 'WHERE d.responsavel_id = $1 OR d.solicitante_id = $1'
              : '';
        const params = usuario.perfil === 'ADMIN' ? [] : [usuario.id];

        const { rows } = await query(
          env,
          `SELECT
             d.*,
             sol.nome AS solicitante_nome,
             coord.nome AS coordenador_nome,
             resp.nome AS responsavel_nome,
             COALESCE(NULLIF(d.paciente_nome_informado, ''), p.nome_completo) AS paciente_nome,
             COALESCE(NULLIF(d.paciente_doc_informado, ''), p.cns, p.cpf) AS paciente_cns,
             p.cpf AS paciente_cpf,
             COALESCE(NULLIF(d.paciente_whatsapp_informado, ''), p.telefone) AS paciente_whatsapp
           FROM demandas_fluxo d
           JOIN usuarios sol ON sol.id = d.solicitante_id
           LEFT JOIN usuarios coord ON coord.id = d.coordenador_id
           LEFT JOIN usuarios resp ON resp.id = d.responsavel_id
           LEFT JOIN acompanhamentos a ON a.id = d.acompanhamento_id
           LEFT JOIN pacientes p ON p.id = a.paciente_id
           ${filtroSql}
           ORDER BY d.criado_em DESC`,
          params
        );
        return json(rows);
      }

      if (method === 'POST' && path === '/api/demandas') {
        const body = await lerBody(request);
        if (!body.titulo?.trim()) {
          return json({ erro: 'O assunto da demanda é obrigatório.' }, 400);
        }

        await query(
          env,
          `ALTER TABLE demandas_fluxo
             ADD COLUMN IF NOT EXISTS paciente_nome_informado VARCHAR(200),
             ADD COLUMN IF NOT EXISTS paciente_doc_informado VARCHAR(40),
             ADD COLUMN IF NOT EXISTS paciente_whatsapp_informado VARCHAR(30),
             ADD COLUMN IF NOT EXISTS anexo_nome VARCHAR(255),
             ADD COLUMN IF NOT EXISTS anexo_tipo VARCHAR(120),
             ADD COLUMN IF NOT EXISTS anexo_url TEXT`
        );

        const categoria = body.categoria || 'DEMANDA_GERAL';
        const protocolo = `DEM-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

        let anexoUrl = body.anexo_base64 || null;
        if (body.anexo_base64 && env.R2_ANEXOS) {
          const salvoR2 = await salvarBase64NoR2(env, {
            base64Data: body.anexo_base64,
            nomeArquivo: body.anexo_nome,
            tipoMime: body.anexo_tipo,
            pasta: 'demandas'
          });
          if (salvoR2) {
            anexoUrl = salvoR2.url;
          }
        }

        let responsavelAutoId = null;
        let statusInicial = 'ENVIADA_COORDENACAO';
        let encaminhadoEm = null;

        if (categoria === 'FLUXO_ANESTESISTA') {
          const usrRoger = await query(
            env,
            `SELECT id FROM usuarios
             WHERE ativo = TRUE AND LOWER(nome) LIKE '%roger%cavalcante%'
             LIMIT 1`
          );
          if (usrRoger.rows.length > 0) {
            responsavelAutoId = usrRoger.rows[0].id;
            statusInicial = 'ENCAMINHADA';
            encaminhadoEm = new Date().toISOString();
          }
        } else if (categoria === 'PROBLEMAS_GLPI_PLANILHA') {
          const usrUmberto = await query(
            env,
            `SELECT id FROM usuarios
             WHERE ativo = TRUE AND LOWER(nome) LIKE '%umberto%neto%'
             LIMIT 1`
          );
          if (usrUmberto.rows.length > 0) {
            responsavelAutoId = usrUmberto.rows[0].id;
            statusInicial = 'ENCAMINHADA';
            encaminhadoEm = new Date().toISOString();
          }
        }

        const { rows } = await query(
          env,
          `INSERT INTO demandas_fluxo
             (protocolo, titulo, descricao, categoria, prioridade, acompanhamento_id,
              solicitante_id, responsavel_id, status, encaminhado_em,
              paciente_nome_informado, paciente_doc_informado, paciente_whatsapp_informado,
              anexo_nome, anexo_tipo, anexo_url)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
           RETURNING *`,
          [
            protocolo,
            body.titulo.trim(),
            body.descricao?.trim() || null,
            categoria,
            body.prioridade === 'URGENCIA' ? 'URGENCIA' : 'NORMAL',
            body.acompanhamento_id || null,
            usuario.id,
            responsavelAutoId,
            statusInicial,
            encaminhadoEm,
            body.paciente_nome?.trim() || null,
            body.paciente_doc?.trim() || null,
            body.paciente_whatsapp?.trim() || null,
            body.anexo_nome || null,
            body.anexo_tipo || null,
            anexoUrl
          ]
        );

        await publicarEventoFila(env, ctx, {
          tipo: 'NOVA_DEMANDA',
          protocolo,
          categoria,
          demanda_id: rows[0].id,
          solicitante_nome: usuario.nome,
          responsavel_id: responsavelAutoId
        });

        return json(rows[0], 201);
      }

      const matchDemAcao = path.match(/^\/api\/demandas\/([^/]+)\/(receber-coordenacao|encaminhar|iniciar|aguardando-marcacao|marcar|devolver|concluir)$/);
      if (method === 'PATCH' && matchDemAcao) {
        const [, demId, acao] = matchDemAcao;
        const body = await lerBody(request);

        if (acao === 'receber-coordenacao') {
          const { rows } = await query(
            env,
            `UPDATE demandas_fluxo
             SET status = 'RECEBIDA_COORDENACAO', coordenador_id = $1, recebido_coord_em = NOW()
             WHERE id = $2 RETURNING *`,
            [usuario.id, demId]
          );
          return json(rows[0]);
        }

        if (acao === 'encaminhar') {
          const { rows } = await query(
            env,
            `UPDATE demandas_fluxo
             SET status = 'ENCAMINHADA',
                 coordenador_id = COALESCE(coordenador_id, $1),
                 recebido_coord_em = COALESCE(recebido_coord_em, NOW()),
                 responsavel_id = $2,
                 parecer_coordenacao = $3,
                 encaminhado_em = NOW()
             WHERE id = $4 RETURNING *`,
            [usuario.id, body.responsavel_id, body.parecer_coordenacao || null, demId]
          );
          return json(rows[0]);
        }

        if (acao === 'iniciar') {
          const { rows } = await query(
            env,
            `UPDATE demandas_fluxo SET status = 'EM_EXECUCAO' WHERE id = $1 RETURNING *`,
            [demId]
          );
          return json(rows[0]);
        }

        if (acao === 'aguardando-marcacao') {
          const { rows } = await query(
            env,
            `UPDATE demandas_fluxo
             SET status = 'AGUARDANDO_MARCACAO', aguardando_marcacao_em = NOW()
             WHERE id = $1 RETURNING *`,
            [demId]
          );
          return json(rows[0]);
        }

        if (acao === 'marcar') {
          const { rows } = await query(
            env,
            `UPDATE demandas_fluxo
             SET status = 'MARCADO',
                 detalhes_marcacao = COALESCE($1, detalhes_marcacao),
                 marcado_em = NOW()
             WHERE id = $2 RETURNING *`,
            [body.detalhes_marcacao || null, demId]
          );
          return json(rows[0]);
        }

        if (acao === 'devolver') {
          const { rows } = await query(
            env,
            `UPDATE demandas_fluxo
             SET status = 'DEVOLVIDA_COORDENACAO',
                 parecer_responsavel = $1,
                 devolvido_em = NOW()
             WHERE id = $2 RETURNING *`,
            [body.parecer_responsavel || '', demId]
          );
          return json(rows[0]);
        }

        if (acao === 'concluir') {
          const { rows } = await query(
            env,
            `UPDATE demandas_fluxo
             SET status = 'CONCLUIDA', concluido_em = NOW()
             WHERE id = $1 RETURNING *`,
            [demId]
          );
          return json(rows[0]);
        }
      }

      // =====================================================================
      // 9. TAREFAS PRIVADAS COM UPLOAD NO CLOUDFLARE R2 (/api/tarefas)
      // =====================================================================
      if (method === 'GET' && path === '/api/tarefas') {
        const filtroSql = isAdmin ? 't.coordenador_id = $1' : 't.colaborador_id = $1';
        const { rows } = await query(
          env,
          `SELECT
             t.id, t.titulo, t.descricao,
             t.coordenador_id, coord.nome AS coordenador_nome,
             t.colaborador_id, colab.nome AS colaborador_nome,
             t.prioridade, TO_CHAR(t.prazo, 'YYYY-MM-DD') AS prazo,
             t.status, t.parecer_colaborador,
             t.anexo_nome, t.anexo_tipo, t.anexo_base64,
             t.criado_em, t.recebido_em, t.iniciado_em, t.finalizado_em, t.concluido_em
           FROM tarefas t
           LEFT JOIN usuarios coord ON coord.id = t.coordenador_id
           LEFT JOIN usuarios colab ON colab.id = t.colaborador_id
           WHERE ${filtroSql}
           ORDER BY t.criado_em DESC`,
          [usuario.id]
        );
        return json(rows);
      }

      if (method === 'POST' && path === '/api/tarefas') {
        if (!isAdmin) return json({ erro: 'Apenas a coordenação pode criar tarefas.' }, 403);
        const body = await lerBody(request);
        const { rows } = await query(
          env,
          `INSERT INTO tarefas
             (titulo, descricao, coordenador_id, colaborador_id, prioridade, prazo, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'ATRIBUIDA')
           RETURNING *`,
          [
            body.titulo?.trim(),
            body.descricao?.trim() || null,
            usuario.id,
            body.colaborador_id,
            body.prioridade === 'URGENCIA' ? 'URGENCIA' : 'NORMAL',
            body.prazo || null
          ]
        );
        return json(rows[0], 201);
      }

      const matchTarAcao = path.match(/^\/api\/tarefas\/([^/]+)\/(receber|iniciar|devolver|concluir|reabrir)$/);
      if (method === 'PATCH' && matchTarAcao) {
        const [, tarId, acao] = matchTarAcao;
        const body = await lerBody(request);

        if (acao === 'receber') {
          const { rows } = await query(
            env,
            `UPDATE tarefas SET status = 'RECEBIDA', recebido_em = NOW()
             WHERE id = $1 AND colaborador_id = $2 RETURNING *`,
            [tarId, usuario.id]
          );
          return json(rows[0]);
        }

        if (acao === 'iniciar') {
          const { rows } = await query(
            env,
            `UPDATE tarefas
             SET status = 'EM_ANDAMENTO', recebido_em = COALESCE(recebido_em, NOW()), iniciado_em = NOW()
             WHERE id = $1 AND colaborador_id = $2 RETURNING *`,
            [tarId, usuario.id]
          );
          return json(rows[0]);
        }

        if (acao === 'devolver') {
          let urlAnexoR2 = body.anexo_base64 || null;
          if (body.anexo_base64 && env.R2_ANEXOS) {
            const salvoR2 = await salvarBase64NoR2(env, {
              base64Data: body.anexo_base64,
              nomeArquivo: body.anexo_nome,
              tipoMime: body.anexo_tipo,
              pasta: 'tarefas'
            });
            if (salvoR2) {
              urlAnexoR2 = salvoR2.url;
            }
          }

          const { rows } = await query(
            env,
            `UPDATE tarefas
             SET status = 'DEVOLVIDA',
                 parecer_colaborador = $1,
                 anexo_nome = $2,
                 anexo_tipo = $3,
                 anexo_base64 = $4,
                 recebido_em = COALESCE(recebido_em, NOW()),
                 iniciado_em = COALESCE(iniciado_em, NOW()),
                 finalizado_em = NOW()
             WHERE id = $5 AND colaborador_id = $6 RETURNING *`,
            [
              body.parecer_colaborador?.trim() || '',
              body.anexo_nome || null,
              body.anexo_tipo || null,
              urlAnexoR2,
              tarId,
              usuario.id
            ]
          );
          return json(rows[0]);
        }

        if (acao === 'concluir') {
          const { rows } = await query(
            env,
            `UPDATE tarefas SET status = 'CONCLUIDA', concluido_em = NOW()
             WHERE id = $1 AND coordenador_id = $2 RETURNING *`,
            [tarId, usuario.id]
          );
          return json(rows[0]);
        }

        if (acao === 'reabrir') {
          const { rows } = await query(
            env,
            `UPDATE tarefas SET status = 'ATRIBUIDA'
             WHERE id = $1 AND coordenador_id = $2 RETURNING *`,
            [tarId, usuario.id]
          );
          return json(rows[0]);
        }
      }

      // =====================================================================
      // 10. PORTAL DO COLABORADOR (/api/portal)
      // =====================================================================
      if (method === 'GET' && path === '/api/portal/resumo') {
        const [comRes, demRes, tarRes, agRes, eqRes, msgRes] = await Promise.all([
          query(
            env,
            `SELECT c.id, c.titulo, c.categoria, c.conteudo, c.autor_nome, c.criado_em,
                    EXISTS(SELECT 1 FROM portal_comunicados_lidos l WHERE l.comunicado_id = c.id AND l.usuario_id = $1) AS lido
             FROM portal_comunicados c ORDER BY c.criado_em DESC LIMIT 30`,
            [usuario.id]
          ),
          query(
            env,
            `SELECT d.id, d.protocolo, d.titulo, d.descricao, d.prioridade, d.status,
                    d.parecer_coordenacao, d.detalhes_marcacao, d.criado_em,
                    sol.nome AS solicitante_nome, resp.nome AS responsavel_nome
             FROM demandas_fluxo d
             JOIN usuarios sol ON sol.id = d.solicitante_id
             LEFT JOIN usuarios resp ON resp.id = d.responsavel_id
             WHERE ${isAdmin ? '1=1' : '(d.responsavel_id = $1 OR d.solicitante_id = $1)'}
             ORDER BY d.criado_em DESC LIMIT 25`,
            isAdmin ? [] : [usuario.id]
          ),
          query(
            env,
            `SELECT t.id, t.titulo, t.descricao, t.prioridade, t.status,
                    TO_CHAR(t.prazo, 'DD/MM/YYYY') AS prazo_br, coord.nome AS coordenador_nome
             FROM tarefas t
             LEFT JOIN usuarios coord ON coord.id = t.coordenador_id
             WHERE ${isAdmin ? 't.coordenador_id = $1' : 't.colaborador_id = $1'}
             ORDER BY t.criado_em DESC LIMIT 25`,
            [usuario.id]
          ),
          query(
            env,
            `SELECT ag.id, ag.profissional_nome,
                    TO_CHAR(ag.data_atendimento, 'YYYY-MM-DD') AS data_iso,
                    TO_CHAR(ag.data_atendimento, 'DD/MM/YYYY') AS data_br,
                    ag.hora_inicio, ag.local_atendimento, ag.limite_vagas,
                    pr.nome AS procedimento_nome,
                    (SELECT COUNT(*)::int FROM agenda_pacientes ap WHERE ap.agenda_id = ag.id) AS ocupadas
             FROM agendas ag
             LEFT JOIN procedimentos pr ON pr.id = ag.procedimento_id
             ORDER BY ag.data_atendimento ASC, ag.hora_inicio ASC LIMIT 30`
          ),
          query(
            env,
            `SELECT u.id, u.nome, u.cargo, u.perfil,
                    (SELECT COUNT(*)::int FROM portal_mensagens m WHERE m.remetente_id = u.id AND m.destinatario_id = $1 AND m.lida = FALSE) AS nao_lidas
             FROM usuarios u WHERE u.ativo = TRUE AND u.id <> $1 ORDER BY u.nome ASC`,
            [usuario.id]
          ),
          query(
            env,
            `SELECT id, remetente_id, destinatario_id, texto, lida, criado_em
             FROM portal_mensagens
             WHERE remetente_id = $1 OR destinatario_id = $1
             ORDER BY criado_em ASC LIMIT 200`,
            [usuario.id]
          )
        ]);

        return json({
          colaborador: {
            id: usuario.id,
            nome: usuario.nome,
            cargo: usuario.cargo,
            perfil: usuario.perfil,
            email: usuario.email,
            unidade: 'Núcleo de Regulação Assistencial - Pam Salgadinho Sede'
          },
          comunicados: comRes.rows,
          caixa_entrada: demRes.rows,
          pendencias: tarRes.rows,
          agendas: agRes.rows,
          equipe: eqRes.rows,
          mensagens: msgRes.rows
        });
      }

      if (method === 'POST' && path === '/api/portal/comunicados') {
        if (!isAdmin) return json({ erro: 'Acesso restrito à coordenação.' }, 403);
        const { titulo, categoria, conteudo } = await lerBody(request);
        const { rows } = await query(
          env,
          `INSERT INTO portal_comunicados (titulo, categoria, conteudo, autor_id, autor_nome)
           VALUES ($1, $2, $3, $4, $5) RETURNING *`,
          [titulo.trim(), categoria?.trim() || 'Coordenação', conteudo.trim(), usuario.id, usuario.nome]
        );
        return json(rows[0], 201);
      }

      const matchComLer = path.match(/^\/api\/portal\/comunicados\/([^/]+)\/ler$/);
      if (method === 'POST' && matchComLer) {
        await query(
          env,
          `INSERT INTO portal_comunicados_lidos (comunicado_id, usuario_id)
           VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [matchComLer[1], usuario.id]
        );
        return json({ ok: true });
      }

      if (method === 'POST' && path === '/api/portal/mensagens') {
        const { destinatario_id, texto } = await lerBody(request);
        const { rows } = await query(
          env,
          `INSERT INTO portal_mensagens (remetente_id, destinatario_id, texto)
           VALUES ($1, $2, $3) RETURNING *`,
          [usuario.id, destinatario_id, texto.trim()]
        );
        return json(rows[0], 201);
      }

      const matchMsgLer = path.match(/^\/api\/portal\/mensagens\/([^/]+)\/ler$/);
      if (method === 'PATCH' && matchMsgLer) {
        await query(
          env,
          `UPDATE portal_mensagens SET lida = TRUE
           WHERE remetente_id = $1 AND destinatario_id = $2 AND lida = FALSE`,
          [matchMsgLer[1], usuario.id]
        );
        return json({ ok: true });
      }

      if (method === 'PATCH' && path === '/api/portal/senha') {
        const { senha_atual, nova_senha } = await lerBody(request);
        if (!senha_atual || !nova_senha || nova_senha.length < 4) {
          return json({ erro: 'Informe a senha atual e a nova senha (mín. 4 caracteres).' }, 400);
        }
        const uRes = await query(env, 'SELECT senha_hash FROM usuarios WHERE id = $1', [usuario.id]);
        const ok = await conferirSenha(senha_atual, uRes.rows[0].senha_hash);
        if (!ok) return json({ erro: 'Senha atual incorreta.' }, 401);

        const novoHash = await gerarHashSenha(nova_senha);
        await query(env, 'UPDATE usuarios SET senha_hash = $1 WHERE id = $2', [novoHash, usuario.id]);
        return json({ mensagem: 'Sua senha foi alterada com sucesso.' });
      }

      return json({ erro: `Rota não encontrada: ${method} ${path}` }, 404);
    } catch (err) {
      console.error('Erro no Cloudflare Worker NRA:', err);
      return json({ erro: err.message || 'Erro interno no Cloudflare Worker.' }, 500);
    }
  },

  /**
   * Consumidor da Cloudflare Queue (gxbank): processa auditoria LGPD e eventos em segundo plano.
   */
  async queue(batch, env) {
    for (const msg of batch.messages) {
      try {
        const evento = msg.body || {};
        if (evento.tipo === 'AUDITORIA_ACOMPANHAMENTO' && evento.acompanhamento_id) {
          await query(
            env,
            `INSERT INTO historico_auditoria
               (acompanhamento_id, usuario_id, usuario_nome, status_anterior, status_novo, observacao)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              evento.acompanhamento_id,
              evento.usuario_id || null,
              evento.usuario_nome || 'Sistema NRA',
              evento.status_anterior || null,
              evento.status_novo || 'NOVO',
              evento.observacao || 'Movimentação registrada via fila assíncrona.'
            ]
          );
        }
        msg.ack();
      } catch (err) {
        console.error('Erro ao processar mensagem da Queue gxbank:', err);
        msg.retry();
      }
    }
  }
};