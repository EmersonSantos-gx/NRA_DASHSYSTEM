import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Inbox,
  CheckSquare,
  Megaphone,
  FileText,
  CalendarDays,
  MessageSquare,
  Send,
  Plus,
  Search,
  Play,
  RotateCcw,
  KeyRound,
  UserCheck,
  Clock,
  RefreshCw,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import api from '../services/api';

function formatarDataBR(dataISO) {
  if (!dataISO) return '—';
  const partes = String(dataISO).slice(0, 10).split('-');
  if (partes.length !== 3) return dataISO;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function formatarDataHoraBR(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

const DOCUMENTOS_PADRAO_NRA = [
  { nome: 'POP_01_Regulacao_Ambulatorial_NRA_2026.pdf', categoria: 'Protocolo', data: '28/11/2026', tipo: 'PDF' },
  { nome: 'Checklist_Documentos_Obrigatorios_SUS.pdf', categoria: 'Triagem', data: '15/11/2026', tipo: 'PDF' },
  { nome: 'Termo_Ciencia_LGPD_PAM_Salgadinho.pdf', categoria: 'Normativa', data: '10/11/2026', tipo: 'PDF' },
  { nome: 'Tabela_Procedimentos_SIGTAP_NRA.xlsx', categoria: 'Catálogo', data: '01/11/2026', tipo: 'XLSX' },
  { nome: 'Fluxo_Recebimento_Encaminhamento_Demandas.pdf', categoria: 'Fluxo', data: '25/10/2026', tipo: 'PDF' }
];

export default function MeuPerfil({
  usuarioLogado = {
    id: 'demo-user',
    nome: 'Lucas Mendes',
    cargo: 'Técnico em Regulação Assistencial',
    perfil: 'OPERADOR'
  },
  onIrParaAba,
  onRecarregarSistema,
  onNotificar
}) {
  const isAdmin = usuarioLogado?.perfil === 'ADMIN';
  const isSolicitante = usuarioLogado?.perfil === 'SOLICITANTE';

  const [abaInterna, setAbaInterna] = useState(
    isSolicitante ? 'comunicados' : 'caixa_entrada'
  );
  const [carregando, setCarregando] = useState(true);
  const [dadosPortal, setDadosPortal] = useState({
    colaborador: null,
    comunicados: [],
    caixa_entrada: [],
    pendencias: [],
    agendas: [],
    equipe: [],
    mensagens: []
  });

  // Estados de Demandas recebidas (Caixa de Entrada)
  const [demandaSelecionadaId, setDemandaSelecionadaId] = useState(null);
  const [parecerDevolucao, setParecerDevolucao] = useState('');
  const [detalhesMarcacao, setDetalhesMarcacao] = useState('');

  // Estados de Comunicados
  const [comunicadoAbertoId, setComunicadoAbertoId] = useState(null);
  const [novoComTitulo, setNovoComTitulo] = useState('');
  const [novoComCat, setNovoComCat] = useState('Coordenação');
  const [novoComTexto, setNovoComTexto] = useState('');

  // Estados de Documentos
  const [buscaDoc, setBuscaDoc] = useState('');
  const [catDoc, setCatDoc] = useState('Todas');

  // Estados de Agenda / Calendário
  const hoje = new Date();
  const [mesCal, setMesCal] = useState([hoje.getFullYear(), hoje.getMonth()]);
  const [diaSelecionado, setDiaSelecionado] = useState(hoje.toISOString().slice(0, 10));

  // Estados de Mensagens Internas
  const [contatoId, setContatoId] = useState(null);
  const [textoMsg, setTextoMsg] = useState('');

  // Modal de troca de senha
  const [modalSenha, setModalSenha] = useState(false);
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');

  useEffect(() => {
    if (isSolicitante) {
      setAbaInterna((atual) =>
        ['comunicados', 'mensagens'].includes(atual) ? atual : 'comunicados'
      );
    }
  }, [isSolicitante]);

  const carregarPortal = useCallback(async () => {
    setCarregando(true);
    try {
      const { data } = await api.get('/portal/resumo');
      setDadosPortal(data);
      if (!contatoId && data.equipe?.length > 0) {
        setContatoId(data.equipe[0].id);
      }
      if (!demandaSelecionadaId && data.caixa_entrada?.length > 0) {
        setDemandaSelecionadaId(data.caixa_entrada[0].id);
      }
    } catch (err) {
      if (onNotificar) {
        onNotificar(
          err.response?.data?.erro || 'Erro ao carregar dados do Portal do Colaborador.',
          'erro'
        );
      }
    } finally {
      setCarregando(false);
    }
  }, [contatoId, demandaSelecionadaId, onNotificar]);

  useEffect(() => {
    carregarPortal();
  }, [carregarPortal]);

  const contadores = useMemo(() => {
    const demandasAbertas = (dadosPortal.caixa_entrada || []).filter(
      (d) => d.status !== 'CONCLUIDA'
    ).length;
    const pendAbertas = (dadosPortal.pendencias || []).filter(
      (p) => p.status !== 'CONCLUIDA' && p.status !== 'DEVOLVIDA'
    ).length;
    const comNaoLidos = (dadosPortal.comunicados || []).filter((c) => !c.lido).length;
    const msgsNaoLidas = (dadosPortal.equipe || []).reduce(
      (acc, u) => acc + (u.nao_lidas || 0),
      0
    );
    return { demandasAbertas, pendAbertas, comNaoLidos, msgsNaoLidas };
  }, [dadosPortal]);

  const NAVEGACAO = isSolicitante
    ? [
        { id: 'comunicados', label: 'Comunicados', Icon: Megaphone, badge: contadores.comNaoLidos },
        { id: 'mensagens', label: 'Mensagens internas', Icon: MessageSquare, badge: contadores.msgsNaoLidas }
      ]
    : [
        { id: 'caixa_entrada', label: 'Caixa de entrada (Demandas)', Icon: Inbox, badge: contadores.demandasAbertas },
        { id: 'pendencias', label: 'Minhas pendências (Tarefas)', Icon: CheckSquare, badge: contadores.pendAbertas },
        { id: 'comunicados', label: 'Comunicados', Icon: Megaphone, badge: contadores.comNaoLidos },
        { id: 'documentos', label: 'Documentos', Icon: FileText, badge: 0 },
        { id: 'agenda', label: 'Agenda e calendário', Icon: CalendarDays, badge: 0 },
        { id: 'mensagens', label: 'Mensagens internas', Icon: MessageSquare, badge: contadores.msgsNaoLidas }
      ];

  const demandaAtiva = useMemo(
    () =>
      (dadosPortal.caixa_entrada || []).find((d) => d.id === demandaSelecionadaId) ||
      dadosPortal.caixa_entrada?.[0] ||
      null,
    [dadosPortal.caixa_entrada, demandaSelecionadaId]
  );

  async function handleIniciarDemanda(id) {
    try {
      await api.patch(`/demandas/${id}/iniciar`);
      await carregarPortal();
      if (onRecarregarSistema) await onRecarregarSistema();
      if (onNotificar) onNotificar('Atendimento da demanda iniciado.');
    } catch (err) {
      if (onNotificar) onNotificar(err.response?.data?.erro || 'Erro ao iniciar demanda.', 'erro');
    }
  }

  async function handleAguardandoMarcacao(id) {
    try {
      await api.patch(`/demandas/${id}/aguardando-marcacao`);
      await carregarPortal();
      if (onRecarregarSistema) await onRecarregarSistema();
      if (onNotificar) onNotificar('Status atualizado para Aguardando Marcação.');
    } catch (err) {
      if (onNotificar) onNotificar(err.response?.data?.erro || 'Erro ao atualizar demanda.', 'erro');
    }
  }

  async function handleMarcarDemanda(id) {
    try {
      await api.patch(`/demandas/${id}/marcar`, {
        detalhes_marcacao: detalhesMarcacao.trim() || null
      });
      setDetalhesMarcacao('');
      await carregarPortal();
      if (onRecarregarSistema) await onRecarregarSistema();
      if (onNotificar) onNotificar('Demanda atualizada para Marcado!');
    } catch (err) {
      if (onNotificar) onNotificar(err.response?.data?.erro || 'Erro ao marcar demanda.', 'erro');
    }
  }

  async function handleDevolverDemanda(id) {
    if (!parecerDevolucao.trim()) return;
    try {
      await api.patch(`/demandas/${id}/devolver`, {
        parecer_responsavel: parecerDevolucao.trim()
      });
      setParecerDevolucao('');
      await carregarPortal();
      if (onRecarregarSistema) await onRecarregarSistema();
      if (onNotificar) onNotificar('Resposta enviada de volta para a Coordenação!');
    } catch (err) {
      if (onNotificar) onNotificar(err.response?.data?.erro || 'Erro ao devolver demanda.', 'erro');
    }
  }

  async function handlePublicarComunicado(e) {
    e.preventDefault();
    if (!novoComTitulo.trim() || !novoComTexto.trim()) return;
    try {
      await api.post('/portal/comunicados', {
        titulo: novoComTitulo,
        categoria: novoComCat,
        conteudo: novoComTexto
      });
      setNovoComTitulo('');
      setNovoComTexto('');
      await carregarPortal();
      if (onNotificar) onNotificar('Comunicado publicado para toda a equipe do NRA.');
    } catch (err) {
      if (onNotificar) onNotificar(err.response?.data?.erro || 'Erro ao publicar comunicado.', 'erro');
    }
  }

  async function handleAbrirComunicado(com) {
    const vaiAbrir = comunicadoAbertoId !== com.id;
    setComunicadoAbertoId(vaiAbrir ? com.id : null);
    if (vaiAbrir && !com.lido) {
      try {
        await api.post(`/portal/comunicados/${com.id}/ler`);
        setDadosPortal((prev) => ({
          ...prev,
          comunicados: prev.comunicados.map((item) =>
            item.id === com.id ? { ...item, lido: true } : item
          )
        }));
      } catch {
        // Ignora falha silenciosa
      }
    }
  }

  async function handleSelecionarContato(id) {
    setContatoId(id);
    try {
      await api.patch(`/portal/mensagens/${id}/ler`);
      setDadosPortal((prev) => ({
        ...prev,
        equipe: prev.equipe.map((u) => (u.id === id ? { ...u, nao_lidas: 0 } : u))
      }));
    } catch {
      // Ignora falha silenciosa
    }
  }

  async function handleEnviarMensagem(e) {
    e.preventDefault();
    if (!contatoId || !textoMsg.trim()) return;
    try {
      await api.post('/portal/mensagens', {
        destinatario_id: contatoId,
        texto: textoMsg.trim()
      });
      setTextoMsg('');
      await carregarPortal();
    } catch (err) {
      if (onNotificar) onNotificar(err.response?.data?.erro || 'Erro ao enviar mensagem.', 'erro');
    }
  }

  async function handleAlterarSenha(e) {
    e.preventDefault();
    try {
      const { data } = await api.patch('/portal/senha', {
        senha_atual: senhaAtual,
        nova_senha: novaSenha
      });
      setModalSenha(false);
      setSenhaAtual('');
      setNovaSenha('');
      if (onNotificar) onNotificar(data.mensagem || 'Senha atualizada com sucesso.');
    } catch (err) {
      if (onNotificar) onNotificar(err.response?.data?.erro || 'Erro ao alterar senha.', 'erro');
    }
  }

  const colaborador = dadosPortal.colaborador || {
    nome: usuarioLogado?.nome || 'Colaborador NRA',
    cargo: usuarioLogado?.cargo || 'Técnico em Regulação',
    unidade: 'Núcleo de Regulação Assistencial - Pam Salgadinho Sede'
  };

  const iniciais = colaborador.nome
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const docsFiltrados = useMemo(() => {
    return DOCUMENTOS_PADRAO_NRA.filter((d) => {
      const bateBusca = d.nome.toLowerCase().includes(buscaDoc.toLowerCase());
      const bateCat = catDoc === 'Todas' || d.categoria === catDoc;
      return bateBusca && bateCat;
    });
  }, [buscaDoc, catDoc]);

  const conversaAtiva = useMemo(() => {
    if (!contatoId) return [];
    return (dadosPortal.mensagens || []).filter(
      (m) => m.remetente_id === contatoId || m.destinatario_id === contatoId
    );
  }, [dadosPortal.mensagens, contatoId]);

  const contatoAtivo = (dadosPortal.equipe || []).find((u) => u.id === contatoId) || null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Cabeçalho Institucional do Colaborador */}
        <div className="bg-slate-900/85 border border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xl">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#085041] to-[#1D9E75] border border-[#C8963C]/50 flex items-center justify-center text-lg font-extrabold text-[#f0cc82] shadow-lg shrink-0">
              {iniciais || 'NR'}
            </div>
            <div className="space-y-0.5">
              <h2 className="text-lg sm:text-xl font-bold text-white">{colaborador.nome}</h2>
              <p className="text-xs sm:text-sm font-medium text-slate-300">{colaborador.cargo}</p>
              <p className="text-xs font-semibold text-[#1D9E75] flex items-center gap-1.5 pt-0.5">
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                {colaborador.unidade}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={carregarPortal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#1D9E75] ${carregando ? 'animate-spin' : ''}`} />
              Atualizar Caixa
            </button>

            <button
              type="button"
              onClick={() => setModalSenha(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-[#f0cc82] cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Alterar Senha
            </button>
          </div>
        </div>

        {/* Navegação das Seções do Portal */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {NAVEGACAO.map(({ id, label, Icon, badge }) => {
            const ativa = abaInterna === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setAbaInterna(id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border whitespace-nowrap transition-all cursor-pointer ${
                  ativa
                    ? 'bg-gradient-to-r from-[#085041] to-[#1D9E75] text-white border-[#1D9E75]/60 shadow-md'
                    : 'bg-slate-900/75 text-slate-300 border-slate-800 hover:text-white hover:border-slate-700'
                }`}
              >
                <Icon className={`w-4 h-4 ${ativa ? 'text-[#f0cc82]' : 'text-[#1D9E75]'}`} />
                <span>{label}</span>
                {badge > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500 text-white">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 1. CAIXA DE ENTRADA (DEMANDAS RECEBIDAS) */}
        {!isSolicitante && abaInterna === 'caixa_entrada' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Demandas Recebidas ({dadosPortal.caixa_entrada.length})
                </span>
                {onIrParaAba && (
                  <button
                    type="button"
                    onClick={() => onIrParaAba('demandas')}
                    className="text-[11px] text-[#1D9E75] hover:underline font-semibold cursor-pointer"
                  >
                    Abrir Fluxo Completo →
                  </button>
                )}
              </div>

              {dadosPortal.caixa_entrada.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Nenhuma demanda encaminhada para você no momento.
                </div>
              ) : (
                <div className="divide-y divide-slate-800/70 max-h-[520px] overflow-y-auto">
                  {dadosPortal.caixa_entrada.map((d) => {
                    const selecionada = demandaAtiva?.id === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDemandaSelecionadaId(d.id)}
                        className={`w-full text-left p-4 transition-colors cursor-pointer space-y-1.5 ${
                          selecionada ? 'bg-[#085041]/25' : 'hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono font-bold text-[#f0cc82]">
                            {d.protocolo}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold">
                            {d.status}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white line-clamp-1">{d.titulo}</p>
                        <p className="text-[11px] text-slate-400">
                          Enviado por: <strong className="text-slate-200">{d.solicitante_nome}</strong>
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {formatarDataHoraBR(d.criado_em)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-slate-900/80 border border-slate-800 rounded-2xl p-5 sm:p-6">
              {!demandaAtiva ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500 py-16">
                  Selecione uma demanda na caixa de entrada ao lado para visualizar e responder.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded bg-slate-800 text-[#f0cc82]">
                          {demandaAtiva.protocolo}
                        </span>
                        <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          {demandaAtiva.status}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-lg font-bold text-white mt-2">
                        {demandaAtiva.titulo}
                      </h3>
                      <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-[#1D9E75]" />
                        Solicitante: <strong className="text-white">{demandaAtiva.solicitante_nome}</strong> •{' '}
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        {formatarDataHoraBR(demandaAtiva.criado_em)}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 text-xs sm:text-sm text-slate-200 whitespace-pre-line">
                    {demandaAtiva.descricao || 'Sem observações adicionais registradas.'}
                  </div>

                  {demandaAtiva.parecer_coordenacao && (
                    <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-400/30 text-xs">
                      <span className="font-bold text-indigo-300 uppercase block mb-1">
                        Orientação da Coordenação:
                      </span>
                      <p className="text-slate-200">{demandaAtiva.parecer_coordenacao}</p>
                    </div>
                  )}

                  {demandaAtiva.detalhes_marcacao && (
                    <div className="p-3.5 rounded-xl bg-teal-500/10 border border-teal-400/30 text-xs text-teal-200">
                      <strong>Marcação Registrada:</strong> {demandaAtiva.detalhes_marcacao}
                    </div>
                  )}

                  {demandaAtiva.status !== 'CONCLUIDA' && (
                    <div className="pt-3 border-t border-slate-800 space-y-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        {demandaAtiva.status === 'ENCAMINHADA' && (
                          <button
                            type="button"
                            onClick={() => handleIniciarDemanda(demandaAtiva.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-400/40 text-xs font-semibold cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5" /> Iniciar Atendimento
                          </button>
                        )}

                        {demandaAtiva.status !== 'AGUARDANDO_MARCACAO' &&
                          demandaAtiva.status !== 'MARCADO' && (
                            <button
                              type="button"
                              onClick={() => handleAguardandoMarcacao(demandaAtiva.id)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 text-orange-200 border border-orange-400/40 text-xs font-semibold cursor-pointer"
                            >
                              Aguardando Marcação
                            </button>
                          )}
                      </div>

                      {demandaAtiva.status !== 'MARCADO' && (
                        <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                          <label className="block text-xs font-semibold text-teal-300">
                            Atualizar como Marcado (Data / Horário / Local)
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={detalhesMarcacao}
                              onChange={(e) => setDetalhesMarcacao(e.target.value)}
                              placeholder="Ex: Marcado para 05/12/2026 às 09:00 — PAM Salgadinho"
                              className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={() => handleMarcarDemanda(demandaAtiva.id)}
                              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer shrink-0"
                            >
                              Confirmar Marcado
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                        <label className="block text-xs font-semibold text-[#f0cc82]">
                          Responder / Devolver Parecer para a Coordenação
                        </label>
                        <textarea
                          rows={2}
                          value={parecerDevolucao}
                          onChange={(e) => setParecerDevolucao(e.target.value)}
                          placeholder="Escreva a resposta ou providência realizada para esta demanda..."
                          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={!parecerDevolucao.trim()}
                            onClick={() => handleDevolverDemanda(demandaAtiva.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#085041] to-[#1D9E75] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Enviar Resposta à Coordenação
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 2. MINHAS PENDÊNCIAS (TAREFAS PRIVADAS ATRIBUÍDAS) */}
        {!isSolicitante && abaInterna === 'pendencias' && (
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Minhas Tarefas e Pendências ({dadosPortal.pendencias.length})
              </h3>
              {onIrParaAba && (
                <button
                  type="button"
                  onClick={() => onIrParaAba('tarefas')}
                  className="text-xs text-[#1D9E75] hover:underline font-semibold cursor-pointer"
                >
                  Gerenciar na Aba Tarefas →
                </button>
              )}
            </div>

            {dadosPortal.pendencias.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Nenhuma pendência atribuída a você no momento.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {dadosPortal.pendencias.map((t) => (
                  <div
                    key={t.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/40"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white">{t.titulo}</span>
                        {t.prioridade === 'URGENCIA' && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40">
                            Urgência
                          </span>
                        )}
                      </div>
                      {t.descricao && <p className="text-xs text-slate-400">{t.descricao}</p>}
                      <p className="text-[11px] text-slate-500">
                        Enviada por: {t.coordenador_nome || 'Coordenação'} • Prazo:{' '}
                        {t.prazo_br || 'Sem prazo definido'}
                      </p>
                    </div>

                    <span className="text-xs font-semibold px-3 py-1 rounded-full bg-slate-800 text-slate-200 self-start sm:self-center">
                      {t.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. COMUNICADOS INTERNOS (CAIXAS EXPANSIVAS COM DESTAQUE NOVO) */}
        {abaInterna === 'comunicados' && (
          <div className="space-y-4">
            {isAdmin && (
              <form
                onSubmit={handlePublicarComunicado}
                className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  <Plus className="w-4 h-4" /> Publicar Novo Comunicado para a Equipe NRA
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input
                    type="text"
                    required
                    value={novoComTitulo}
                    onChange={(e) => setNovoComTitulo(e.target.value)}
                    placeholder="Título do comunicado..."
                    className="sm:col-span-3 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white focus:outline-none focus:border-[#1D9E75]"
                  />
                  <input
                    type="text"
                    value={novoComCat}
                    onChange={(e) => setNovoComCat(e.target.value)}
                    placeholder="Categoria (ex: Coordenação)"
                    className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white focus:outline-none focus:border-[#1D9E75]"
                  />
                </div>
                <div className="space-y-2.5">
                  <textarea
                    rows={4}
                    required
                    value={novoComTexto}
                    onChange={(e) => setNovoComTexto(e.target.value)}
                    placeholder="Escreva ou cole o texto completo do comunicado institucional..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white resize-y focus:outline-none focus:border-[#1D9E75]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#085041] to-[#1D9E75] hover:from-[#0a6350] hover:to-[#22b586] text-white text-xs font-semibold cursor-pointer shadow-md"
                    >
                      Publicar Comunicado
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="space-y-3">
              {dadosPortal.comunicados.length === 0 ? (
                <div className="bg-slate-900/60 border border-dashed border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500">
                  Nenhum comunicado publicado no momento.
                </div>
              ) : (
                dadosPortal.comunicados.map((com) => {
                  const aberto = comunicadoAbertoId === com.id;
                  const novo = !com.lido;

                  return (
                    <div
                      key={com.id}
                      className={`rounded-2xl border transition-all overflow-hidden ${
                        novo
                          ? 'bg-[#085041]/20 border-[#1D9E75]/60 shadow-lg'
                          : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleAbrirComunicado(com)}
                        className="w-full text-left p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-800/30 transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {novo && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-[#1D9E75] text-white shadow-sm">
                                NOVO
                              </span>
                            )}
                            <h4
                              className={`text-sm sm:text-base font-bold truncate ${
                                novo ? 'text-[#f0cc82]' : 'text-white'
                              }`}
                            >
                              {com.titulo}
                            </h4>
                          </div>
                          <p className="text-[11px] text-slate-400">
                            Por <strong className="text-slate-300">{com.autor_nome}</strong> •{' '}
                            {formatarDataHoraBR(com.criado_em)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#085041]/40 text-emerald-300 border border-[#1D9E75]/40">
                            {com.categoria}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px] font-semibold text-slate-300">
                            {aberto ? (
                              <>
                                Recolher <ChevronUp className="w-3.5 h-3.5 text-[#1D9E75]" />
                              </>
                            ) : (
                              <>
                                Ler <ChevronDown className="w-3.5 h-3.5 text-[#1D9E75]" />
                              </>
                            )}
                          </span>
                        </div>
                      </button>

                      {aberto && (
                        <div className="px-4 sm:px-5 pb-4 sm:pb-5">
                          <div className="p-4 rounded-xl bg-slate-950/85 border border-slate-800 max-h-72 overflow-y-auto text-xs sm:text-sm text-slate-200 whitespace-pre-line break-words leading-relaxed">
                            {com.conteudo}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* 4. DOCUMENTOS E PROTOCOLOS DO NRA */}
        {!isSolicitante && abaInterna === 'documentos' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="relative sm:col-span-2">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={buscaDoc}
                  onChange={(e) => setBuscaDoc(e.target.value)}
                  placeholder="Buscar POP, manual ou protocolo..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-white"
                />
              </div>
              <select
                value={catDoc}
                onChange={(e) => setCatDoc(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-white"
              >
                <option value="Todas">Todas as categorias</option>
                {[...new Set(DOCUMENTOS_PADRAO_NRA.map((d) => d.categoria))].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase text-slate-400">
                    <th className="py-3 px-4">Documento</th>
                    <th className="py-3 px-4">Categoria</th>
                    <th className="py-3 px-4">Atualização</th>
                    <th className="py-3 px-4 text-right">Formato</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs sm:text-sm">
                  {docsFiltrados.map((d) => (
                    <tr key={d.nome} className="hover:bg-slate-800/40">
                      <td className="py-3.5 px-4 font-semibold text-white">{d.nome}</td>
                      <td className="py-3.5 px-4">
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 text-emerald-300">
                          {d.categoria}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-400">{d.data}</td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-300">
                        {d.tipo}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 5. AGENDA E CALENDÁRIO */}
        {!isSolicitante && abaInterna === 'agenda' && (() => {
          const [ano, mes] = mesCal;
          const primeiroDia = new Date(ano, mes, 1).getDay();
          const totalDias = new Date(ano, mes + 1, 0).getDate();
          const nomeMes = new Date(ano, mes, 1).toLocaleDateString('pt-BR', {
            month: 'long',
            year: 'numeric'
          });
          const eventosDoDia = (dadosPortal.agendas || []).filter(
            (ag) => ag.data_iso === diaSelecionado
          );

          return (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <button
                    type="button"
                    onClick={() =>
                      setMesCal(([y, m]) => (m === 0 ? [y - 1, 11] : [y, m - 1]))
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-sm cursor-pointer"
                  >
                    ‹
                  </button>
                  <span className="text-sm font-bold text-white capitalize">{nomeMes}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setMesCal(([y, m]) => (m === 11 ? [y + 1, 0] : [y, m + 1]))
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-sm cursor-pointer"
                  >
                    ›
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
                  {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, idx) => (
                    <div key={idx} className="py-1.5 font-bold text-slate-500">
                      {d}
                    </div>
                  ))}
                  {Array.from({ length: primeiroDia }).map((_, idx) => (
                    <div key={`vazio-${idx}`} />
                  ))}
                  {Array.from({ length: totalDias }).map((_, idx) => {
                    const dia = idx + 1;
                    const iso = `${ano}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
                    const temAgenda = (dadosPortal.agendas || []).some((a) => a.data_iso === iso);
                    const selecionado = diaSelecionado === iso;
                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => setDiaSelecionado(iso)}
                        className={`py-2 rounded-xl font-semibold relative cursor-pointer transition-colors ${
                          selecionado
                            ? 'bg-[#1D9E75] text-white'
                            : 'bg-slate-950/60 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {dia}
                        {temAgenda && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#f0cc82] absolute bottom-1 left-1/2 -translate-x-1/2" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">
                    Agendas em {formatarDataBR(diaSelecionado)}
                  </h3>
                  {onIrParaAba && (
                    <button
                      type="button"
                      onClick={() => onIrParaAba('agenda')}
                      className="text-xs text-[#1D9E75] hover:underline font-semibold cursor-pointer"
                    >
                      Abrir Agendas →
                    </button>
                  )}
                </div>

                {eventosDoDia.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    Nenhuma agenda cadastrada para esta data.
                  </p>
                ) : (
                  eventosDoDia.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-white">{ev.profissional_nome}</p>
                        <p className="text-xs text-slate-400">
                          {ev.procedimento_nome || 'Geral'} • {ev.hora_inicio}h ({ev.local_atendimento})
                        </p>
                      </div>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300">
                        {ev.ocupadas}/{ev.limite_vagas} vagas
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })()}

        {/* 6. MENSAGENS INTERNAS ENTRE COLABORADORES */}
        {abaInterna === 'mensagens' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/60 text-xs font-bold uppercase text-slate-400">
                Equipe NRA ({dadosPortal.equipe.length})
              </div>
              {dadosPortal.equipe.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Nenhum contato disponível no momento.
                </div>
              ) : (
                <div className="divide-y divide-slate-800/70 max-h-96 overflow-y-auto">
                  {dadosPortal.equipe.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => handleSelecionarContato(u.id)}
                      className={`w-full text-left p-3.5 flex items-center justify-between gap-2 cursor-pointer ${
                        contatoId === u.id ? 'bg-[#085041]/25' : 'hover:bg-slate-800/50'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-white">{u.nome}</p>
                        <p className="text-[11px] text-slate-400">{u.cargo}</p>
                      </div>
                      {u.nao_lidas > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500 text-white">
                          {u.nao_lidas}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-8 bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between min-h-[360px]">
              {!contatoAtivo ? (
                <div className="my-auto text-center text-xs text-slate-500">
                  Selecione um colega ou a Coordenação ao lado para iniciar uma conversa interna.
                </div>
              ) : (
                <>
                  <div className="border-b border-slate-800 pb-3 mb-3">
                    <h4 className="text-sm font-bold text-white">{contatoAtivo.nome}</h4>
                    <p className="text-[11px] text-slate-400">{contatoAtivo.cargo}</p>
                  </div>

                  <div className="flex-1 space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {conversaAtiva.length === 0 ? (
                      <p className="text-xs text-slate-500 text-center py-8">
                        Nenhuma mensagem trocada ainda. Envie a primeira abaixo.
                      </p>
                    ) : (
                      conversaAtiva.map((m) => {
                        const minha = m.remetente_id === usuarioLogado.id;
                        return (
                          <div
                            key={m.id}
                            className={`flex flex-col ${minha ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`max-w-[80%] px-3.5 py-2 rounded-2xl text-xs sm:text-sm ${
                                minha
                                  ? 'bg-[#085041] text-white border border-[#1D9E75]/40'
                                  : 'bg-slate-950 text-slate-200 border border-slate-800'
                              }`}
                            >
                              {m.texto}
                            </div>
                            <span className="text-[10px] text-slate-500 mt-0.5">
                              {formatarDataHoraBR(m.criado_em)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form onSubmit={handleEnviarMensagem} className="flex gap-2 pt-3 mt-3 border-t border-slate-800">
                    <input
                      type="text"
                      value={textoMsg}
                      onChange={(e) => setTextoMsg(e.target.value)}
                      placeholder={`Mensagem interna para ${contatoAtivo.nome}...`}
                      className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D9E75] text-white text-xs font-semibold cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Enviar
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}

        {/* Modal de Alteração da Própria Senha */}
        {modalSenha && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setModalSenha(false)}
          >
            <form
              onSubmit={handleAlterarSenha}
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm p-6 space-y-4 shadow-2xl"
            >
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#f0cc82]" />
                Alterar Minha Senha
              </h3>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Senha atual *</label>
                  <input
                    type="password"
                    required
                    value={senhaAtual}
                    onChange={(e) => setSenhaAtual(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Nova senha *</label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={novaSenha}
                    onChange={(e) => setNovaSenha(e.target.value)}
                    placeholder="Mínimo 4 caracteres"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalSenha(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#1D9E75] text-white text-xs font-semibold cursor-pointer"
                >
                  Salvar Nova Senha
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}