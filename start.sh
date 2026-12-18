#!/data/data/com.termux/files/usr/bin/bash
# Liga a IA local no celular velho: Ollama + porteiro com segredo + túnel HTTPS.
# O Ollama fica só dentro do celular (127.0.0.1). Quem sai para a internet
# é o porteiro, e só responde com o segredo.
set -e
cd "$(dirname "$0")"

termux-wake-lock || true

echo "Instalando o que falta (só na primeira vez)..."
command -v node >/dev/null 2>&1 || pkg install -y nodejs
command -v cloudflared >/dev/null 2>&1 || pkg install -y cloudflared
command -v curl >/dev/null 2>&1 || pkg install -y curl
# QR para o sistema de foto: opcional, se falhar o texto abaixo continua valendo.
command -v qrencode >/dev/null 2>&1 || pkg install -y qrencode || true

if ! curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  echo "Ligando o Ollama..."
  nohup ollama serve > ollama.log 2>&1 &
  echo $! > .ollama.pid
  for i in $(seq 1 30); do
    curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1 && break
    sleep 1
  done
fi

echo "Conferindo o modelo qwen3:1.7b..."
ollama pull qwen3:1.7b

if [ ! -s .segredo.txt ]; then
  node -e "require('fs').writeFileSync('.segredo.txt', require('crypto').randomBytes(24).toString('hex'))"
  chmod 600 .segredo.txt
  echo "Segredo novo gerado neste celular."
fi

if [ -f .porteiro.pid ] && kill -0 "$(cat .porteiro.pid)" 2>/dev/null; then
  echo "Porteiro já estava ligado."
else
  nohup node server.js > porteiro.log 2>&1 &
  echo $! > .porteiro.pid
  sleep 1
fi

# Túnel HTTPS: o escritório (site https) não consegue chamar endereço
# http da rede de casa; o túnel entrega um endereço https protegido
# pelo segredo do porteiro. O endereço muda a cada vez que religar.
if [ -f .tunel.pid ] && kill -0 "$(cat .tunel.pid)" 2>/dev/null; then
  echo "Túnel já estava ligado."
else
  : > tunel.log
  nohup cloudflared tunnel --url http://127.0.0.1:8787 > tunel.log 2>&1 &
  echo $! > .tunel.pid
fi

URL=""
for i in $(seq 1 30); do
  URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' tunel.log | head -1 || true)
  [ -n "$URL" ] && break
  sleep 1
done

IP=$(ip -4 addr show wlan0 2>/dev/null | grep -o 'inet [0-9.]*' | cut -d' ' -f2 || true)

echo
echo "============================================================"
echo " IA DO CELULAR LIGADA"
if [ -n "$URL" ]; then
  echo " Endereço para o escritório (provedor compatível/OpenAI):"
  echo "   $URL/v1"
else
  echo " Túnel ainda subindo: veja tunel.log em alguns segundos."
fi
[ -n "$IP" ] && echo " Na rede de casa (teste): http://$IP:8787/v1"
echo " Modelo: qwen3:1.7b"
echo " Segredo (cole no escritório como chave, nunca no chat):"
echo "   $(cat .segredo.txt)"
echo " Testar: ./test.sh    Parar tudo: ./stop.sh"
echo " Deixe o celular na tomada e o Termux aberto."
echo "============================================================"

# Sistema de foto: um QR com endereço + modelo + segredo juntos.
# Tire foto desta tela com o outro celular e abra a foto no leitor
# "ler-foto-ia-celular.html": ele identifica cada valor e entrega
# com botão de copiar, sem digitar nada e sem mandar segredo no chat.
if [ -n "$URL" ] && command -v qrencode >/dev/null 2>&1; then
  echo
  echo " FOTO: fotografe este QR com o outro celular e abra a foto no leitor."
  qrencode -t ANSIUTF8 "ESC3D|$URL/v1|qwen3:1.7b|$(cat .segredo.txt)"
fi
