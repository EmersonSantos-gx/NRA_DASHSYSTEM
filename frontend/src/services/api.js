import axios from 'axios';

export const WORKER_ORIGIN = 'https://nra-api-worker.emsantos-dev.workers.dev';

function normalizarBaseUrl(url) {
  if (!url || typeof url !== 'string') return `${WORKER_ORIGIN}/api`;
  const limpa = url.trim().replace(/\/+$/, '');
  return limpa || `${WORKER_ORIGIN}/api`;
}

const urlConfigurada =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? import.meta.env.VITE_API_URL
    : `${WORKER_ORIGIN}/api`;

export const API_BASE_URL = normalizarBaseUrl(urlConfigurada);

export function resolverUrlArquivo(caminhoOuBase64) {
  if (!caminhoOuBase64) return null;
  if (caminhoOuBase64.startsWith('data:') || caminhoOuBase64.startsWith('http')) {
    return caminhoOuBase64;
  }
  const baseSemApi = API_BASE_URL.replace(/\/api$/, '');
  return `${baseSemApi}${caminhoOuBase64.startsWith('/') ? '' : '/'}${caminhoOuBase64}`;
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000
});

api.interceptors.request.use(
  (config) => {
    try {
      if (typeof window !== 'undefined') {
        const token = localStorage.getItem('regulasus_token');
        if (token) {
          config.headers = config.headers || {};
          config.headers.Authorization = `Bearer ${token}`;
        }
      }
    } catch {
      // Ignora bloqueio de storage do navegador
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (!error.response) {
      const destino = `${API_BASE_URL}${error.config?.url || ''}`;
      error.mensagemAmigavel = `Falha de conexão com o Cloudflare Worker (${destino}). Verifique sua conexão com a internet.`;
    } else if (error.response.status === 401) {
      try {
        if (typeof window !== 'undefined' && localStorage.getItem('regulasus_token')) {
          localStorage.removeItem('regulasus_token');
          window.dispatchEvent(new Event('regulasus:logout'));
        }
      } catch {
        // Ignora bloqueio de storage do navegador
      }
    }

    return Promise.reject(error);
  }
);

export default api;