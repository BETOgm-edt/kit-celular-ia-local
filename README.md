# IA local no celular velho (Redmi, 6 GB de RAM)

Transforma o celular velho no servidor de IA dos agentes do escritório,
sem cota mensal. Modelo: `qwen3:1.7b` (o de 4b fica fora: com 6 GB ele
aperta demais e o Android mata o processo).

## Antes de tudo: não deixar o Android matar o Termux

No Redmi (MIUI/HyperOS), senão a IA cai quando a tela apaga:

1. Configurações > Apps > Termux > Bateria > **Sem restrições**.
2. Configurações > Apps > Termux > **Início automático: ligado**.
3. Deixe o celular **na tomada**, de preferência sem capa, num lugar
   ventilado. Ele esquenta trabalhando; calor derruba a velocidade.

## Baixar e atualizar pelo GitHub

No Termux, primeira vez:

```bash
pkg install -y git
git clone https://github.com/BETOgm-edt/kit-celular-ia-local.git
cd kit-celular-ia-local
```

Atualizar depois (o `.segredo.txt` local não é apagado nem enviado):

```bash
cd ~/kit-celular-ia-local
git pull
```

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

## Novidade v2: sistema de foto (QR)

O `./start.sh` agora também mostra um QR com endereço + modelo + segredo
juntos. Fotografe o QR com o outro celular e abra a foto em
`ler-foto-ia-celular.html`: ele identifica cada valor e entrega com botão
de copiar para colar no escritório, sem digitar e sem mandar segredo no
chat. Se o QR não aparecer (sem `qrencode`), os valores em texto continuam
valendo como antes. Atualizar por cima da pasta antiga mantém o mesmo
segredo (`.segredo.txt` não vai no zip).

## Acesso SSH da Quati ao Termux (sem copiar chave na mão)

A chave **pública** da Quati fica em `quati.pub` neste repositório (chave
pública pode ser pública; a privada nunca sai da Quati). No Termux do
Redmi, um comando baixa e instala direto, sem risco de quebrar a linha
ao copiar:

O repositório é privado, então o `curl` direto no raw do GitHub não
funciona sem login. Baixe pelo clone/pull e instale do arquivo local:

```bash
pkg install -y openssh git
cd ~
git clone https://github.com/BETOgm-edt/kit-celular-ia-local.git
mkdir -p ~/.ssh && chmod 700 ~/.ssh
cp ~/kit-celular-ia-local/quati.pub ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
sshd
```

Se a pasta já existir, troque o clone por
`cd ~/kit-celular-ia-local && git pull`. Se um dia o repositório virar
público, o atalho é:
`curl -fsSL https://raw.githubusercontent.com/BETOgm-edt/kit-celular-ia-local/main/quati.pub -o ~/.ssh/authorized_keys`

Isso substitui o `authorized_keys` anterior. Com o Tailscale ligado no
Redmi, a Quati entra por SSH na porta 8022 e faz o resto (clone/pull,
`./start.sh`, testes e logs) sem você digitar comando por comando.
Para revogar o acesso: apague a linha do `~/.ssh/authorized_keys` ou
pare o `sshd` (`pkill sshd`).
