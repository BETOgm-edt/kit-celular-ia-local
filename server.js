// Porteiro da IA local: protege o Ollama com segredo e organiza a fila.
// Sem dependências: só Node.js. O Ollama nunca fica exposto direto.
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 8787);
const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const MODELOS = ['qwen3:0.6b', 'qwen3:1.7b'];
const MODELO_PADRAO = 'qwen3:0.6b';
const MAX_CORPO = 256 * 1024;
const MAX_TOKENS = 350;
const TIMEOUT_MS = 10 * 60 * 1000;

function lerSegredo() {
  if (process.env.AGENT_SECRET) return process.env.AGENT_SECRET.trim();
  try { return fs.readFileSync('.segredo.txt', 'utf8').trim(); } catch { return ''; }
}
const SEGREDO = lerSegredo();
if (!SEGREDO || SEGREDO.length < 16) {
  console.error('ERRO: segredo ausente ou curto. Rode ./start.sh (ele gera .segredo.txt) ou defina AGENT_SECRET.');
  process.exit(1);
}

// ---------- fila serial: um agente por vez ----------
let cadeia = Promise.resolve();
let naFila = 0;
let executando = null;
function enfileirar(rotulo, tarefa) {
  naFila++;
  const resultado = cadeia.then(async () => {
    naFila--;
    executando = rotulo;
    const inicio = Date.now();
    try { return await tarefa(); }
    finally {
      console.log(`[fila] ${rotulo} terminou em ${Math.round((Date.now() - inicio) / 1000)}s`);
      executando = null;
    }
  });
  // mantém a cadeia viva mesmo se uma tarefa falhar
  cadeia = resultado.catch(() => {});
  return resultado;
}

// ---------- limite de pedidos por IP ----------
const janelas = new Map();
function dentroDoLimite(ip) {
  const agora = Date.now();
  const lista = (janelas.get(ip) || []).filter((t) => agora - t < 60000);
  if (lista.length >= 30) { janelas.set(ip, lista); return false; }
  lista.push(agora);
  janelas.set(ip, lista);
  return true;
}

function autorizado(req) {
  const cab = req.headers.authorization || '';
  const enviado = cab.startsWith('Bearer ') ? cab.slice(7).trim() : '';
  if (!enviado) return false;
  const a = Buffer.from(enviado);
  const b = Buffer.from(SEGREDO);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function responder(res, status, objeto) {
  const corpo = JSON.stringify(objeto);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  });
  res.end(corpo);
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let tamanho = 0;
    const partes = [];
    req.on('data', (p) => {
      tamanho += p.length;
      if (tamanho > MAX_CORPO) { reject(new Error('corpo grande demais')); req.destroy(); return; }
      partes.push(p);
    });
    req.on('end', () => {
      try { resolve(partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {}); }
      catch { reject(new Error('JSON inválido')); }
    });
    req.on('error', reject);
  });
}

async function chamarOllama(modelo, mensagens, maxTokens) {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelo,
        messages: mensagens,
        think: false,
        stream: false,
        keep_alive: '30m',
        options: {
          num_ctx: 2048,
          num_predict: Math.min(Number(maxTokens) || 220, MAX_TOKENS),
          num_thread: 4,
          temperature: 0.6,
        },
      }),
      signal: controle.signal,
    });
    const texto = await r.text();
    let bruto;
    try { bruto = JSON.parse(texto); } catch { bruto = { erro_bruto: texto.slice(0, 500) }; }
    const dados = r.status === 200 ? {
      id: 'chatcmpl-local',
      object: 'chat.completion',
      model: modelo,
      choices: [{ index: 0, message: { role: 'assistant', content: bruto.message?.content || '' }, finish_reason: bruto.done_reason || 'stop' }],
      usage: { prompt_tokens: bruto.prompt_eval_count || 0, completion_tokens: bruto.eval_count || 0 },
    } : bruto;
    return { status: r.status, dados };
  } finally { clearTimeout(relogio); }
}

function modeloValido(m) { return MODELOS.includes(m) ? m : MODELO_PADRAO; }

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const ip = req.socket.remoteAddress || 'desconhecido';

  if (req.method === 'OPTIONS') return responder(res, 204, {});
  if (url.pathname === '/health' && req.method === 'GET') {
    return responder(res, 200, { ok: true, servico: 'porteiro-ia-local', na_fila: naFila, executando });
  }
  if (!autorizado(req)) return responder(res, 401, { error: { message: 'Segredo inválido ou ausente. Use Authorization: Bearer <seu segredo>.' } });
  if (!dentroDoLimite(ip)) return responder(res, 429, { error: { message: 'Muitos pedidos em 1 minuto. Espere um pouco.' } });

  try {
    if (url.pathname === '/v1/models' && req.method === 'GET') {
      return responder(res, 200, { object: 'list', data: MODELOS.map((id) => ({ id, object: 'model', owned_by: 'local' })) });
    }

    if (url.pathname === '/fila' && req.method === 'GET') {
      return responder(res, 200, { executando, aguardando: naFila });
    }

    // Compatível com OpenAI: é este endereço que o escritório usa.
    if (url.pathname === '/v1/chat/completions' && req.method === 'POST') {
      const corpo = await lerCorpo(req);
      if (corpo.stream) return responder(res, 400, { error: { message: 'Streaming não é suportado neste kit. Use stream: false.' } });
      if (!Array.isArray(corpo.messages) || !corpo.messages.length) {
        return responder(res, 400, { error: { message: 'Envie messages: [{role, content}].' } });
      }
      const modelo = modeloValido(corpo.model);
      const posicao = naFila + (executando ? 1 : 0);
      const resultado = await enfileirar(`chat ${modelo}`, () => chamarOllama(modelo, corpo.messages, corpo.max_tokens));
      if (resultado.status !== 200) {
        return responder(res, 502, { error: { message: `Ollama respondeu ${resultado.status}. O modelo ${modelo} já foi baixado? Rode ./start.sh.`, detalhe: resultado.dados } });
      }
      resultado.dados.fila_posicao_ao_entrar = posicao;
      return responder(res, 200, resultado.dados);
    }

    // Missão multiagente: papéis revezam no mesmo modelo, um por vez.
    if (url.pathname === '/fila/missao' && req.method === 'POST') {
      const corpo = await lerCorpo(req);
      const missao = String(corpo.missao || '').trim();
      const agentes = Array.isArray(corpo.agentes) ? corpo.agentes.slice(0, 11) : [];
      if (!missao || !agentes.length) {
        return responder(res, 400, { error: { message: 'Envie missao (texto) e agentes: [{nome, papel}] (máximo 11).' } });
      }
      const modelo = modeloValido(corpo.modelo);
      const entregas = await enfileirar(`missão com ${agentes.length} agentes (${modelo})`, async () => {
        const feitas = [];
        for (const agente of agentes) {
          const nome = String(agente.nome || 'Agente').slice(0, 60);
          const papel = String(agente.papel || '').slice(0, 2000);
          const anteriores = feitas.map((f) => `### ${f.nome}\n${f.texto}`).join('\n\n').slice(-6000);
          const mensagens = [
            { role: 'system', content: `Você é ${nome}, um agente de uma equipe de conteúdo. ${papel} Responda em português do Brasil, direto e resumido. Nada é publicado sem aprovação do Beto.` },
            { role: 'user', content: `Missão: ${missao}\n\n${anteriores ? `O que a equipe já fez:\n${anteriores}\n\n` : ''}Faça só a sua parte, sem repetir os outros.` },
          ];
          const r = await chamarOllama(modelo, mensagens, corpo.max_tokens || 500);
          const texto = r.dados?.choices?.[0]?.message?.content || `[falhou: Ollama respondeu ${r.status}]`;
          feitas.push({ nome, texto });
          console.log(`[missão] ${nome} entregou (${texto.length} caracteres)`);
        }
        return feitas;
      });
      return responder(res, 200, { modelo, missao, entregas, aviso: 'Nada foi publicado. Tudo aguarda aprovação.' });
    }

    return responder(res, 404, { error: { message: 'Rota não encontrada. Use /health, /v1/models, /v1/chat/completions, /fila ou /fila/missao.' } });
  } catch (e) {
    const status = e.name === 'AbortError' ? 504 : 400;
    return responder(res, status, { error: { message: e.name === 'AbortError' ? 'A IA local demorou demais (10 min). Tente o modelo qwen3:0.6b ou um pedido menor.' : e.message } });
  }
});

servidor.listen(PORT, '0.0.0.0', () => {
  console.log(`Porteiro no ar na porta ${PORT}. Ollama em ${OLLAMA_URL}. Modelos: ${MODELOS.join(', ')}.`);
});
