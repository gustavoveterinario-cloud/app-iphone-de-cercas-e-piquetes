#!/bin/sh
# Roda todos os testes na raiz do projeto. Para no fim com erro se algum falhar.
cd "$(dirname "$0")/.." || exit 1
mkdir -p testes/saida; falhas=""
roda() { n=$1; shift; if timeout 240 "$@" > "testes/saida/$n.log" 2>&1; then echo "ok     $n"; else echo "FALHOU $n"; tail -25 "testes/saida/$n.log"; falhas="$falhas $n"; fi; }
roda geo python3 testes/geo.py
for t in desvio rabo; do roda $t node testes/$t.js; done
python3 testes/servidor.py > /dev/null 2>&1 & S=$!
trap 'kill $S 2>/dev/null' EXIT; sleep 1
for t in bussola lado porteira campo medidas volta padrao manual corredor projetos aprovar enviar importar repasse android salto canto; do roda $t node testes/$t.js; done
roda e2e node testes/e2e.js $S     # derruba o servidor para testar sem internet: sempre por último
[ -z "$falhas" ] || { echo "Falharam:$falhas"; exit 1; }
echo "Todos passaram"
