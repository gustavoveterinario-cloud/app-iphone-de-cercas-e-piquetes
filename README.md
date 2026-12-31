# Cercas e piquetes

App web instalável (PWA) para iPhone (Safari) e Android (Chrome). Sem servidor, sem conta, sem mapa de fundo: os dados ficam só no aparelho.

## Publicar
Precisa de um endereço HTTPS (o navegador só libera o GPS assim). Suba todos os arquivos desta pasta em qualquer hospedagem estática, por exemplo GitHub Pages. Nenhum dado da fazenda vai junto: a pasta só tem o programa.

## Instalar no Android
1. Abra o endereço no Chrome, com internet.
2. Toque em Instalar na tela que aparece, ou em ⋮ > Adicionar à tela inicial.
3. Abra pelo ícone Cercas e permita a localização precisa.
4. Em Arquivo, confira "App gravado no aparelho: funciona sem internet".

O Chrome pode não abrir a lista de compartilhamento para KMZ. Nesse caso o arquivo vai para Downloads.

## Instalar no iPhone
1. Abra o endereço no Safari do iPhone, com internet.
2. Compartilhar > Adicionar à Tela de Início.
3. Abra pelo ícone, permita a localização (com Localização Precisa ligada).
4. Em Arquivo, confira "App gravado no aparelho: funciona sem internet".
5. Ponha em modo avião, abra de novo e teste no quintal antes de ir a campo.

## Atualizar o programa
Ao mudar um arquivo, troque `VERSAO` em `sw.js`. Os dados cadastrados são mantidos.

## Filtros do GPS
- Ao percorrer, leitura que exigiria mais de 54 km/h desde a última leitura boa é salto falso e fica de fora. Desvio que dura vários segundos ainda pode passar.
- No canto, só entram leituras feitas depois do toque no botão.

## Limites
- GPS de celular: erro típico de 3 a 5 m a céu aberto. Não serve para georreferenciamento nem divisa legal.
- Com a tela apagada ou outro app aberto, o aparelho corta o GPS do app.
- Apagar o ícone apaga os dados. Envie o arquivo com frequência.
- O app sabe que o arquivo saiu, não que a pessoa recebeu. Por isso nunca exclui nada sozinho.
- O resultado do repasse fica só no aparelho e não vai no KMZ. Envie como texto ao encerrar a volta.

## Identificação dos itens
Cada item leva no KMZ uma identificação fixa (`cg_id`, no ExtendedData), que o acompanha nos outros aparelhos (`gid`). Ao importar, item igual é ignorado e item alterado abre a pergunta: substituir, manter os dois ou não trazer. Em KMZ antigo ou do Google Earth, sem `cg_id`, vale a mesma geometria ou o mesmo nome no mesmo lugar.

## Arquivos
`geo.js` cálculos (WGS84, UTM), `divisa.js` corredor e sobreposição entre vizinhos, `kml.js` KML/KMZ, `app.js` telas, `sw.js` uso offline, `libs.js` fflate, polygon-clipping, splaytree (MIT), robust-predicates (domínio público) e geomagnetism/WMM2025 (Apache 2.0).

## Envio
Cada item guarda em `env` a data do último envio e um resumo do conteúdo que saiu no arquivo. Se o conteúdo atual não bate com o resumo, o item conta como alterado e volta para "Enviar o que falta". No KMZ, `cg_id` é a identificação fixa do item: não muda quando ele é editado e enviado de novo.

## Desenvolvimento
`manual.html` é o manual do usuário; `ferramentas/telas.js` refaz as figuras dele.

Os testes usam Playwright com Chromium e, em `geo.py`, `pyproj`. Rode tudo com:

    pip install pyproj && npm i --no-save playwright@1.63.0 && npx playwright install chromium
    sh testes/todos.sh

O GitHub roda o mesmo roteiro em todo pull request e a cada mudança na `main` (`.github/workflows/testes.yml`). A publicação no Pages não espera o resultado: mude por pull request e só junte com os testes verdes.

O `e2e.js` derruba o servidor no final, para testar sem internet. Testado em campo num iPhone SE em modo avião (27/12/2026); `campo.js` repete aquele percurso.

Para refazer `libs.js`:

    npm i --no-save fflate@0.8.4 geomagnetism@0.2.0 polygon-clipping@0.15.7 esbuild@0.28.2
    npx esbuild ferramentas/libs-entrada.js --bundle --minify --format=iife --target=safari15 --outfile=libs.js
