import { useMemo, useState } from 'react';
import {
  Stethoscope,
  Plus,
  Search,
  Building2,
  UserRound,
  Power,
  Trash2,
  AlertTriangle,
  X
} from 'lucide-react';
import api from '../services/api';

const BLOCOS_ATENDIMENTO = [
  'Bloco A',
  'Bloco B',
  'Bloco C',
  'Bloco D',
  'Bloco E',
  'Bloco L',
  'Bloco P'
];

export default function Procedimentos({ procedimentos = [], onRecarregar, onNotificar }) {
  const [nome, setNome] = useState('');
  const [codigoSigtap, setCodigoSigtap] = useState('');
  const [nomeProfissional, setNomeProfissional] = useState('');
  const [blocoAtendimento, setBlocoAtendimento] = useState('Bloco A');
  const [salvando, setSalvando] = useState(false);

  const [busca, setBusca] = useState('');
  const [filtroBloco, setFiltroBloco] = useState('TODOS');
  const [procParaExcluir, setProcParaExcluir] = useState(null);
  const [excluindo, setExcluindo] = useState(false);

  const listaFiltrada = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return procedimentos.filter((p) => {
      const bateBloco =
        filtroBloco === 'TODOS' || (p.bloco_atendimento || '') === filtroBloco;
      const bateTexto =
        !termo ||
        (p.nome || '').toLowerCase().includes(termo) ||
        (p.especialidade || '').toLowerCase().includes(termo) ||
        (p.codigo_sigtap || '').toLowerCase().includes(termo) ||
        (p.bloco_atendimento || '').toLowerCase().includes(termo);
      return bateBloco && bateTexto;
    });
  }, [procedimentos, busca, filtroBloco]);

  async function handleCadastrar(e) {
    e.preventDefault();
    if (!nome.trim() || !nomeProfissional.trim()) return;

    setSalvando(true);
    try {
      await api.post('/procedimentos', {
        nome: nome.trim(),
        codigo_sigtap: codigoSigtap.trim() || '00.00.00.000-0',
        especialidade: nomeProfissional.trim(),
        nome_profissional: nomeProfissional.trim(),
        bloco_atendimento: blocoAtendimento
      });
      setNome('');
      setCodigoSigtap('');
      setNomeProfissional('');
      setBlocoAtendimento('Bloco A');
      if (onRecarregar) await onRecarregar();
      if (onNotificar) onNotificar('Procedimento cadastrado com sucesso!');
    } catch (err) {
      if (onNotificar) {
        onNotificar(err.response?.data?.erro || 'Erro ao cadastrar procedimento.', 'erro');
      }
    } finally {
      setSalvando(false);
    }
  }

  async function handleAlternarStatus(proc) {
    try {
      await api.patch(`/procedimentos/${proc.id}/status`);
      if (onRecarregar) await onRecarregar();
      if (onNotificar) {
        onNotificar(
          proc.ativo ? 'Procedimento desativado.' : 'Procedimento reativado com sucesso!'
        );
      }
    } catch (err) {
      if (onNotificar) {
        onNotificar(err.response?.data?.erro || 'Erro ao alterar status.', 'erro');
      }
    }
  }

  async function handleConfirmarExclusao() {
    if (!procParaExcluir) return;
    setExcluindo(true);
    try {
      await api.delete(`/procedimentos/${procParaExcluir.id}`);
      setProcParaExcluir(null);
      if (onRecarregar) await onRecarregar();
      if (onNotificar) onNotificar('Procedimento excluído definitivamente.');
    } catch (err) {
      if (onNotificar) {
        onNotificar(err.response?.data?.erro || 'Erro ao excluir procedimento.', 'erro');
      }
    } finally {
      setExcluindo(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Formulário de Cadastro de Procedimento */}
      <form
        onSubmit={handleCadastrar}
        className="bg-slate-900/85 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-center gap-2.5 border-b border-slate-800 pb-3">
          <Stethoscope className="w-5 h-5 text-[#1D9E75]" />
          <div>
            <h3 className="text-base font-bold text-white">Novo Procedimento (SIGTAP)</h3>
            <p className="text-xs text-slate-400">
              Cadastre o exame/consulta vinculando o Profissional e o Bloco de Atendimento
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Nome do Procedimento *
            </label>
            <input
              type="text"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex: Ultrassonografia Abdominal"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#1D9E75]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Código SIGTAP
            </label>
            <input
              type="text"
              value={codigoSigtap}
              onChange={(e) => setCodigoSigtap(e.target.value)}
              placeholder="00.00.00.000-0"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-[#1D9E75]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Nome do Profissional *
            </label>
            <input
              type="text"
              required
              value={nomeProfissional}
              onChange={(e) => setNomeProfissional(e.target.value)}
              placeholder="Ex: Dr. Carlos Eduardo"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#1D9E75]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Bloco de Atendimento *
            </label>
            <select
              value={blocoAtendimento}
              onChange={(e) => setBlocoAtendimento(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-[#1D9E75] cursor-pointer"
            >
              {BLOCOS_ATENDIMENTO.map((bloco) => (
                <option key={bloco} value={bloco}>
                  {bloco}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={salvando || !nome.trim() || !nomeProfissional.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#085041] to-[#1D9E75] hover:from-[#0a6350] hover:to-[#22b586] disabled:opacity-50 text-white text-sm font-semibold shadow-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {salvando ? 'Salvando...' : 'Cadastrar Procedimento'}
          </button>
        </div>
      </form>

      {/* Filtros e Listagem */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por procedimento, profissional ou SIGTAP..."
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#1D9E75]"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <select
              value={filtroBloco}
              onChange={(e) => setFiltroBloco(e.target.value)}
              className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-white focus:outline-none focus:border-[#1D9E75] cursor-pointer"
            >
              <option value="TODOS">Todos os Blocos</option>
              {BLOCOS_ATENDIMENTO.map((bloco) => (
                <option key={bloco} value={bloco}>
                  {bloco}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-400 whitespace-nowrap">
              {listaFiltrada.length} registro(s)
            </span>
          </div>
        </div>

        {listaFiltrada.length === 0 ? (
          <div className="p-10 text-center text-xs sm:text-sm text-slate-500">
            Nenhum procedimento encontrado para o filtro aplicado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4 font-semibold">Procedimento / SIGTAP</th>
                  <th className="py-3 px-4 font-semibold">Nome do Profissional</th>
                  <th className="py-3 px-4 font-semibold">Bloco de Atendimento</th>
                  <th className="py-3 px-3 font-semibold text-center">Pacientes</th>
                  <th className="py-3 px-3 font-semibold text-center">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs sm:text-sm">
                {listaFiltrada.map((proc) => (
                  <tr key={proc.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-white">{proc.nome}</p>
                      <p className="text-[11px] font-mono text-slate-400">
                        {proc.codigo_sigtap || '00.00.00.000-0'}
                      </p>
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-slate-200">
                        <UserRound className="w-3.5 h-3.5 text-[#1D9E75] shrink-0" />
                        {proc.especialidade || '—'}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      {proc.bloco_atendimento ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#085041]/35 text-emerald-200 border border-[#1D9E75]/40 text-xs font-semibold">
                          <Building2 className="w-3 h-3 text-[#f0cc82]" />
                          {proc.bloco_atendimento}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">Não informado</span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center font-semibold text-slate-300">
                      {proc.total_pacientes || 0}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          proc.ativo
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {proc.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleAlternarStatus(proc)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                            proc.ativo
                              ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/40'
                              : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-500/40'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          {proc.ativo ? 'Desativar' : 'Reativar'}
                        </button>

                        <button
                          type="button"
                          onClick={() => setProcParaExcluir(proc)}
                          title="Excluir procedimento"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40 text-xs font-semibold cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pop-up de Confirmação de Exclusão */}
      {procParaExcluir && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !excluindo && setProcParaExcluir(null)}
        >
          <div
            className="bg-slate-900 border border-rose-500/40 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-rose-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Excluir Procedimento?</h3>
                  <p className="text-xs text-slate-400">Esta ação não poderá ser desfeita.</p>
                </div>
              </div>
              <button
                type="button"
                disabled={excluindo}
                onClick={() => setProcParaExcluir(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1">
              <p className="font-bold text-white">{procParaExcluir.nome}</p>
              <p className="text-slate-400">
                Profissional: <strong className="text-slate-200">{procParaExcluir.especialidade || '—'}</strong>
                {procParaExcluir.bloco_atendimento && (
                  <> • <strong className="text-emerald-300">{procParaExcluir.bloco_atendimento}</strong></>
                )}
              </p>
              {(procParaExcluir.total_pacientes || 0) > 0 && (
                <p className="text-amber-300 pt-1">
                  Atenção: existem {procParaExcluir.total_pacientes} paciente(s) vinculados. Se preferir manter o histórico, clique em Desativar.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={excluindo}
                onClick={() => setProcParaExcluir(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={excluindo}
                onClick={handleConfirmarExclusao}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {excluindo ? 'Excluindo...' : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}