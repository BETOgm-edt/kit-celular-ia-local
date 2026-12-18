# IA local no celular velho (Redmi, 6 GB de RAM)

Transforma o celular velho no servidor de IA dos agentes do escritório,
sem cota mensal. Modelo: `qwen3:0.6b` (o de 4b fica fora: com 6 GB ele
aperta demais e o Android mata o processo).

## Antes de tudo: não deixar o Android matar o Termux

No Redmi (MIUI/HyperOS), senão a IA cai quando a tela apaga:

1. Configurações > Apps > Termux > Bateria > **Sem restrições**.
2. Configurações > Apps > Termux > **Início automático: ligado**.
3. Deixe o celular **na tomada**, de preferência sem capa, num lugar
   ventilado. Ele esquenta trabalhando; calor derruba a velocidade.

## Ligar

Com o Ollama já instalado e o modelo baixado, dentro desta pasta no Termux:

```bash
chmod +x start.sh test.sh stop.sh
./start.sh
```

Ele instala Node e cloudflared na primeira vez, liga Ollama + porteiro
com segredo + túnel HTTPS, e imprime:

- **Endereço** `https://....trycloudflare.com/v1` → cole no escritório
  como provedor compatível/OpenAI. Esse endereço **muda a cada vez que
  religar** o túnel; o segredo continua o mesmo.
- **Segredo** → cole no escritório como chave. Nunca mande no chat.

Por que túnel: o escritório é um site https, e navegador bloqueia site
https chamando endereço http da rede de casa. O túnel entrega https, e o
porteiro só responde com o segredo. O Ollama em si nunca sai do celular.

## Testar e parar

```bash
./test.sh   # saúde, trava 401 sem segredo e uma resposta real
./stop.sh   # para túnel, porteiro e Ollama
```

## Limites honestos

- Um agente por vez (fila serial): 11 agentes numa missão vão revezar e
  demorar. Para carrossel/roteiro resumido serve; texto longo, não.
- Se cair com `[Process completed (signal 9)]`, foi o Android matando
  processo em segundo plano: confira os passos de bateria acima e
  feche outros apps do celular velho.
- Velocidade real só mede no `./test.sh` neste aparelho.
