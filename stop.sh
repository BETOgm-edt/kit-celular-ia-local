#!/data/data/com.termux/files/usr/bin/bash
cd "$(dirname "$0")"
for f in .tunel.pid .porteiro.pid .ollama.pid; do
  if [ -f "$f" ] && kill -0 "$(cat "$f")" 2>/dev/null; then
    kill "$(cat "$f")" && echo "Parei $(cat "$f") ($f)"
  fi
  rm -f "$f"
done
termux-wake-unlock || true
echo "Tudo parado. O modelo continua baixado para a próxima vez."
