#!/data/data/com.termux/files/usr/bin/bash
# Teste rápido: saúde, trava do segredo e uma resposta de verdade.
cd "$(dirname "$0")"
SEGREDO=$(cat .segredo.txt)

echo "1) Saúde do porteiro:"
curl -s http://127.0.0.1:8787/health; echo
echo "2) Sem segredo (tem que dar 401):"
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8787/v1/models
echo "3) Pergunta de verdade (pode demorar na primeira vez):"
time curl -s http://127.0.0.1:8787/v1/chat/completions \
  -H "Authorization: Bearer $SEGREDO" -H 'Content-Type: application/json' \
  -d '{"model":"qwen3:1.7b","messages":[{"role":"user","content":"Responda só: funcionou"}],"max_tokens":30}'
echo
