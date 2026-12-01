import { useMemo, useState } from 'react';
import {
  GitPullRequestArrow,
  Send,
  UserCheck,
  Paperclip,
  FileText,
  ExternalLink,
  CheckCircle2,
  Clock,
  Play,
  RotateCcw,
  ArrowRightCircle
} from 'lucide-react';
import api, { resolverUrlArquivo } from '../services/api';

const TIPOS_DEMANDA = [
  {
    valor: 'FLUXO_ANESTESISTA',
    label: 'Fluxo de Anestesista',
    destinoLabel: 'Encaminhamento automático direto para: Roger Cavalcante',
    corBadge: 'bg-sky-500/15 text-sky-300 border-sky-500/40'
  },
  {
    valor: 'PROBLEMAS_GLPI_PLANILHA',
    label: 'Problemas no GLPI e/ou Planilha',
    destinoLabel: 'Encaminhamento automático direto para: Umberto Neto',
    corBadge: 'bg-amber-500/15 text-amber-300 border-amber-500/40'
  },
  {
    valor: 'DEMANDA_GERAL',
    label: 'Demanda geral',
    destinoLabel: 'Encaminhamento direto para: Coordenador (Admin)',
    corBadge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
  },
  {
    valor: 'BLOQUEIO_AGENDA',
    label: 'Informações sobre bloqueio de agenda',
    destinoLabel: 'Encaminhamento direto para: Coordenador (Admin)',
    corBadge: 'bg-purple-500/15 text-purple-300 border-purple-500/40'
  }
];

function obterInfoTipo(valor) {
  return (
    TIPOS_DEMANDA.find((t) => t.valor === valor) || {
      valor,
      label: valor || 'Demanda geral',
      destinoLabel: 'Coordenação NRA',
      corBadge: 'bg-slate-800 text-slate-300 border-slate-700'
    }
  );
}

export default function Demandas({
  demandas = [],
  usuarios = [],
  usuarioLogado,
  onRecarregar,
  onNotificar
}) {
  const isSolicitante = usuarioLogado?.perfil === 'SOLICITANTE';
  const isAdmin = usuarioLogado?.perfil === 'ADMIN';

  // Formulário do Solicitante
  const [titulo, setTitulo] = useState('');
  const [categoria, setCategoria] = useState('FLUXO_ANESTESISTA');
  const [pacienteNome, setPacienteNome] = useState('');
  const [pacienteDoc, setPacienteDoc] = useState('');
  const [pacienteWhatsapp, setPacienteWhatsapp] = useState('');
  const [anexo, setAnexo] = useState(null);
  const [enviando, setEnviando] = useState(false);

  // Estados de gestão (Coordenação / Responsável)
  const [demandaAtivaId, setDemandaAtivaId] = useState(null);
  const [responsavelDestino, setResponsavelDestino] = useState('');
  const [parecerCoord, setParecerCoord] = useState('');
  const [parecerResp, setParecerResp] = useState('');
  const [detalhesMarcacao, setDetalhesMarcacao] = useState('');

  const tipoAtual = useMemo(() => obterInfoTipo(categoria), [categoria]);

  const demandaSelecionada = useMemo(
    () => demandas.find((d) => d.id === demandaAtivaId) || demandas[0] || null,
    [demandas, demandaAtivaId]
  );

  function handleSelecionarArquivo(e) {
    const file = e.target.files?.[0];
    if (!file) {
      setAnexo(null);
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      if (onNotificar) onNotificar('O arquivo deve ter no máximo 6 MB.', 'erro');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAnexo({
        nome: file.name,
        tipo: file.type || 'application/octet-stream',
        base64: reader.result
      });
    };
    reader.readAsDataURL(file);
  }

  async function handleCriarDemanda(e) {
    e.preventDefault();
    if (!titulo.trim()) return;
    setEnviando(true);
    try {
      await api.post('/demandas', {
        titulo: titulo.trim(),
        categoria,
        paciente_nome: pacienteNome.trim() || null,
        paciente_doc: pacienteDoc.trim() || null,
        paciente_whatsapp: pacienteWhatsapp.trim() || null,
        anexo_nome: anexo?.nome || null,
        anexo_tipo: anexo?.tipo || null,
        anexo_base64: anexo?.base64 || null
      });

      setTitulo('');
      setPacienteNome('');
      setPacienteDoc('');
      setPacienteWhatsapp('');
      setAnexo(null);

      if (onRecarregar) await onRecarregar();
      if (onNotificar) {
        onNotificar(`Demanda enviada com sucesso! (${tipoAtual.destinoLabel})`);
      }
    } catch (err) {
      if (onNotificar) {
        onNotificar(err.response?.data?.erro || 'Erro ao registrar demanda.', 'erro');
      }
    } finally {
      setEnviando(false);
    }
  }

  async function executarAcao(url, body = {}, msgOk = 'Demanda atualizada.') {
    try {
      await api.patch(url, body);
      setParecerCoord('');
      setParecerResp('');
      setDetalhesMarcacao('');
      if (onRecarregar) await onRecarregar();
      if (onNotificar) onNotificar(msgOk);
    } catch (err) {
      if (onNotificar) {
        onNotificar(err.response?.data?.erro || 'Erro ao processar ação.', 'erro');
      }
    }
  }

  return (
    <div className="space-y-6">
      {/* Formulário Simplificado do Perfil Solicitante */}
      {isSolicitante && (
        <form
          onSubmit={handleCriarDemanda}
          className="bg-slate-900/85 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl"
        >
          <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <GitPullRequestArrow className="w-5 h-5 text-[#1D9E75]" />
              <h3 className="text-base font-bold text-white">Nova Solicitação de Demanda</h3>
            </div>
            <span className={`text-xs font-semibold px-3 py-1 rounded-full border ${tipoAtual.corBadge}`}>
              {tipoAtual.destinoLabel}
            </span>
          </div>

          {/* Assunto e Tipo de Demanda */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Assunto *
              </label>
              <input
                type="text"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Descreva resumidamente o assunto da demanda..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#1D9E75]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Tipo de Demanda *
              </label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-[#1D9E75] cursor-pointer"
              >
                {TIPOS_DEMANDA.map((item) => (
                  <option key={item.valor} value={item.valor}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dados do Paciente + Anexo */}
          <div className="p-4 rounded-2xl bg-slate-950/75 border border-slate-800 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#f0cc82]">
              <UserCheck className="w-4 h-4 text-[#1D9E75]" />
              <span>Dados do Paciente & Anexo</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  value={pacienteNome}
                  onChange={(e) => setPacienteNome(e.target.value)}
                  placeholder="Nome completo do paciente"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#1D9E75]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  CNS ou CPF
                </label>
                <input
                  type="text"
                  value={pacienteDoc}
                  onChange={(e) => setPacienteDoc(e.target.value)}
                  placeholder="Número do CNS (15 dígitos) ou CPF"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#1D9E75]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Número de Contato (WhatsApp)
                </label>
                <input
                  type="text"
                  value={pacienteWhatsapp}
                  onChange={(e) => setPacienteWhatsapp(e.target.value)}
                  placeholder="(82) 99999-9999"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#1D9E75]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Anexar Arquivo (PDF, Imagem ou Documento — máx. 6 MB)
              </label>
              <label className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800/80 border border-dashed border-slate-700 cursor-pointer transition-colors">
                <span className="flex items-center gap-2 text-xs text-slate-300 truncate">
                  <Paperclip className="w-4 h-4 text-[#1D9E75] shrink-0" />
                  {anexo ? anexo.nome : 'Clique para selecionar um arquivo do computador...'}
                </span>
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#085041] text-white shrink-0">
                  {anexo ? 'Trocar arquivo' : 'Escolher arquivo'}
                </span>
                <input
                  type="file"
                  onChange={handleSelecionarArquivo}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={enviando || !titulo.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#085041] to-[#1D9E75] hover:from-[#0a6350] hover:to-[#22b586] disabled:opacity-50 text-white text-sm font-semibold shadow-lg cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {enviando ? 'Enviando Demanda...' : 'Enviar Demanda'}
            </button>
          </div>
        </form>
      )}

      {/* Lista e Detalhes das Demandas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
          <div className="px-4 py-3.5 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Demandas Registradas ({demandas.length})
            </span>
          </div>

          {demandas.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Nenhuma demanda registrada até o momento.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70 max-h-[560px] overflow-y-auto">
              {demandas.map((dem) => {
                const infoTipo = obterInfoTipo(dem.categoria);
                const ativa = demandaSelecionada?.id === dem.id;
                return (
                  <button
                    key={dem.id}
                    type="button"
                    onClick={() => setDemandaAtivaId(dem.id)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer space-y-1.5 ${
                      ativa ? 'bg-[#085041]/25' : 'hover:bg-slate-800/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-bold text-[#f0cc82]">
                        {dem.protocolo}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-200">
                        {dem.status}
                      </span>
                    </div>

                    <p className="text-sm font-bold text-white line-clamp-1">{dem.titulo}</p>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${infoTipo.corBadge}`}>
                        {infoTipo.label}
                      </span>
                      {dem.responsavel_nome && (
                        <span className="text-[11px] text-emerald-300">
                          → {dem.responsavel_nome}
                        </span>
                      )}
                    </div>

                    {dem.paciente_nome && (
                      <p className="text-[11px] text-slate-400 truncate">
                        Paciente: <strong className="text-slate-200">{dem.paciente_nome}</strong>
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Painel de Visualização e Ações da Demanda */}
        <div className="lg:col-span-7 bg-slate-900/80 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-xl">
          {!demandaSelecionada ? (
            <div className="py-16 text-center text-xs text-slate-500">
              Selecione uma demanda ao lado para visualizar os detalhes.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="border-b border-slate-800 pb-4 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded bg-slate-800 text-[#f0cc82]">
                    {demandaSelecionada.protocolo}
                  </span>
                  <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${obterInfoTipo(demandaSelecionada.categoria).corBadge}`}>
                    {obterInfoTipo(demandaSelecionada.categoria).label}
                  </span>
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {demandaSelecionada.status}
                  </span>
                </div>

                <h3 className="text-base sm:text-lg font-bold text-white">
                  {demandaSelecionada.titulo}
                </h3>

                <p className="text-xs text-slate-400 flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-500" />
                    Solicitante: <strong className="text-white">{demandaSelecionada.solicitante_nome}</strong>
                  </span>
                  {demandaSelecionada.responsavel_nome && (
                    <span>
                      • Direcionado para: <strong className="text-emerald-300">{demandaSelecionada.responsavel_nome}</strong>
                    </span>
                  )}
                </p>
              </div>

              {/* Dados do Paciente Informados */}
              {(demandaSelecionada.paciente_nome ||
                demandaSelecionada.paciente_cns ||
                demandaSelecionada.paciente_whatsapp) && (
                <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block">Paciente</span>
                    <strong className="text-white">{demandaSelecionada.paciente_nome || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">CNS / CPF</span>
                    <strong className="text-white font-mono">
                      {demandaSelecionada.paciente_cns || demandaSelecionada.paciente_cpf || '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">WhatsApp</span>
                    <strong className="text-emerald-300">
                      {demandaSelecionada.paciente_whatsapp || '—'}
                    </strong>
                  </div>
                </div>
              )}

              {/* Arquivo Anexo no R2 */}
              {demandaSelecionada.anexo_url && (
                <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-200 truncate">
                    <FileText className="w-4 h-4 text-[#1D9E75] shrink-0" />
                    <span className="truncate">{demandaSelecionada.anexo_nome || 'Arquivo anexo'}</span>
                  </div>
                  <a
                    href={resolverUrlArquivo(demandaSelecionada.anexo_url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#085041] hover:bg-[#1D9E75] text-white text-xs font-semibold shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir Anexo
                  </a>
                </div>
              )}

              {demandaSelecionada.parecer_coordenacao && (
                <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-400/30 text-xs">
                  <strong className="text-indigo-300 block mb-1">Parecer da Coordenação:</strong>
                  <p className="text-slate-200">{demandaSelecionada.parecer_coordenacao}</p>
                </div>
              )}

              {demandaSelecionada.detalhes_marcacao && (
                <div className="p-3.5 rounded-xl bg-teal-500/10 border border-teal-400/30 text-xs text-teal-200">
                  <strong>Marcação Confirmada:</strong> {demandaSelecionada.detalhes_marcacao}
                </div>
              )}

              {demandaSelecionada.parecer_responsavel && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-xs">
                  <strong className="text-emerald-300 block mb-1">Resposta do Responsável:</strong>
                  <p className="text-slate-200">{demandaSelecionada.parecer_responsavel}</p>
                </div>
              )}

              {/* Ações para Coordenação / Responsável */}
              {!isSolicitante && demandaSelecionada.status !== 'CONCLUIDA' && (
                <div className="pt-3 border-t border-slate-800 space-y-3">
                  {isAdmin && (
                    <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                      <label className="block text-xs font-semibold text-[#f0cc82]">
                        Direcionar / Reencaminhar para Responsável
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={responsavelDestino}
                          onChange={(e) => setResponsavelDestino(e.target.value)}
                          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                        >
                          <option value="">Selecione o colaborador...</option>
                          {usuarios
                            .filter((u) => u.ativo && u.perfil !== 'SOLICITANTE')
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.nome} ({u.cargo})
                              </option>
                            ))}
                        </select>
                        <input
                          type="text"
                          value={parecerCoord}
                          onChange={(e) => setParecerCoord(e.target.value)}
                          placeholder="Orientação opcional..."
                          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={!responsavelDestino}
                          onClick={() =>
                            executarAcao(
                              `/demandas/${demandaSelecionada.id}/encaminhar`,
                              {
                                responsavel_id: responsavelDestino,
                                parecer_coordenacao: parecerCoord
                              },
                              'Demanda encaminhada com sucesso!'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1D9E75] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                        >
                          <ArrowRightCircle className="w-3.5 h-3.5" />
                          Encaminhar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            executarAcao(
                              `/demandas/${demandaSelecionada.id}/concluir`,
                              {},
                              'Demanda concluída!'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Concluir Demanda
                        </button>
                      </div>
                    </div>
                  )}

                  {!isAdmin && (
                    <div className="space-y-3">
                      <div className="flex gap-2 flex-wrap">
                        {demandaSelecionada.status === 'ENCAMINHADA' && (
                          <button
                            type="button"
                            onClick={() =>
                              executarAcao(
                                `/demandas/${demandaSelecionada.id}/iniciar`,
                                {},
                                'Atendimento iniciado.'
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-500/20 text-purple-200 border border-purple-400/40 text-xs font-semibold cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5" /> Iniciar Atendimento
                          </button>
                        )}
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                        <label className="block text-xs font-semibold text-teal-300">
                          Registrar Marcação (Data / Horário / Local)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={detalhesMarcacao}
                            onChange={(e) => setDetalhesMarcacao(e.target.value)}
                            placeholder="Ex: Marcado para 05/12/2026 às 09:00"
                            className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              executarAcao(
                                `/demandas/${demandaSelecionada.id}/marcar`,
                                { detalhes_marcacao: detalhesMarcacao },
                                'Marcação registrada!'
                              )
                            }
                            className="px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Confirmar Marcado
                          </button>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                        <label className="block text-xs font-semibold text-[#f0cc82]">
                          Responder / Devolver Parecer
                        </label>
                        <textarea
                          rows={2}
                          value={parecerResp}
                          onChange={(e) => setParecerResp(e.target.value)}
                          placeholder="Informe o retorno da demanda..."
                          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={!parecerResp.trim()}
                            onClick={() =>
                              executarAcao(
                                `/demandas/${demandaSelecionada.id}/devolver`,
                                { parecer_responsavel: parecerResp },
                                'Resposta enviada!'
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D9E75] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Enviar Resposta
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}