# Planejador de rotas da Vortex Airways

> © 2026 Titanocs · Vortex Airways. Todos os direitos reservados. Programa de computador protegido por direito autoral
> (Lei 9.609/98 e Lei 9.610/98).

Site estático (GitHub Pages) com o mapa, a frota e as rotas da Vortex no PilOps: distância e alcance de cada rota, tempo estimado, montagem de planos de trechos, sugestões de rotas (circuitos fechados com rotas cadastradas, classificados em nacionais, continentais e intercontinentais; rotas sem voo que só esperam piloto; aeroportos mais e menos voados), avisos de aeronaves fora da rede (com o piloto que as levou até lá e sugestões de traslado), cobertura das rotas pela frota (o que comprar ou reposicionar) e ranking de pilotos.

Em **Movimentações da frota**, o aviso fica ativo enquanto a última posição coletada da aeronave estiver fora da malha. Ele é encerrado quando uma coleta confirma a aeronave em um aeroporto com rota de partida. O piloto aparece no aviso quando o histórico permite identificar o voo que levou a aeronave até a posição atual. Os voos continuam no histórico, e os retornos recebem o selo verde **✓ Retorno à malha**. Traslados entre aeroportos da malha são neutros. A classificação usa a malha atual. Validação: `node --test tools/movimentacoes.test.mjs`.

## Estrutura

Em **Planejar ida e volta**, cada rota permite montar um retorno direto cadastrado, uma conexão na malha ou um traslado direto. A aeronave escolhida determina a triagem por trecho. Em **Simular nova rota**, informe dois códigos ICAO para ver os circuitos que a ligação fecharia, os modelos com alcance e as opções de reposicionamento segundo a última coleta. A simulação é local ao navegador. O aviso de compatibilidade começa por Congonhas e pelos modelos de código D, E e F catalogados no planejador. Sua referência é a [ficha do DECEA](https://aisweb.decea.mil.br/?codigo=SBSP&i=aerodromos). Alcance e porte são triagem para simulação. Validação: `node --test tools/malha.test.mjs`.

- `docs/`: o site publicado pelo GitHub Pages.
  - `dados.json`: frota, rotas, hubs, pilotos, histórico operacional, variações percentuais e o consumo de referência do comparador de cargas (medianas de combustível por rota e modelo, sem voo, piloto ou data individual) (gerado pela sincronização; não editar à mão). Não leva renda em P$.
  - `reservado.json`: histórico financeiro dos admins, cifrado (AES-GCM). Sem a chave, que fica só com os admins, é ilegível; quem lê é a extensão dos admins (fora deste repositório).
  - `aeronaves.js`: catálogo do Mercado de Aeronaves do PilOps (135 modelos, sem preços publicados) e alcance/cruzeiro aproximados de cada um. Ajuste aqui se um modelo tiver valores diferentes ou se o PilOps lançar aeronaves novas.
  - `aeroportos.js`: coordenadas do OurAirports (gerado por `tools/gerar-aeroportos.mjs`). Ao regenerar, aumente o `?v=` dele em `index.html`.
  - `voos/1.json`, `voos/2.json`...: voos antigos, fechados. Com mais de 800 voos no `dados.json`, os 500 mais velhos vão para um arquivo novo, que não muda mais; o `volumes` do `dados.json` diz quantos são. Cada um tem o par cifrado (`voos/1-reservado.json`).
  - `estimativas.json`: resposta pronta, cifrada, que o Porteiro entrega aos pilotos.
- `docs/vagas.json` e `docs/vagas-ritmo.json`: carga, passageiros e ritmo de cada vaga (não editar à mão).
- `coletor/`: as regras de leitura e publicação. A extensão dos admins e o Porteiro usam cópias destes arquivos.
  - `leitura-vortex.js`: lê frota, hangares, hubs, rotas, pilotos e voos na página da Vortex no PilOps.
  - `leitura-vagas.js`: lê as barras da aba Vagas.
  - `dados.mjs`: confere a leitura e junta os voos ao histórico, sem repetir.
  - `publicacao.mjs`: escolhe os campos que podem ir ao público.
  - `publicacao-github.mjs`: grava tudo num commit só.

## Atualizar os dados

A sincronização é automática. Não há nada para rodar no computador.

1. A extensão dos admins lê a Vortex no PilOps a cada 30 minutos, com o navegador aberto e o PilOps logado. O botão **Sincronizar agora** faz o mesmo na hora.
2. A leitura vai para o **Porteiro**, um programa na Cloudflare. Ele confirma no PilOps que a conta é de um admin da Vortex e é ele que guarda o acesso de gravação no GitHub.
3. A extensão faz as contas e envia um arquivo por vez. O Porteiro cifra os que levam P$, recusa P$ nos públicos e, no fim, grava tudo num commit só. Nada muda no site antes disso.
4. O GitHub Pages mostra a versão nova em 1 a 2 minutos. A página aberta se atualiza sozinha.

O que protege os dados:

- Uma leitura incompleta não apaga o que já está publicado, e uma leitura mais velha não entra por cima de uma mais nova.
- Nenhum pedido ao Porteiro passa de 384 KB. A Cloudflare dá 10 ms de processador por pedido, e o gasto dele depende só do tamanho.
- Se o PilOps não mostrar os números de algumas vagas, elas ficam com a última leitura boa e as outras são atualizadas. A mensagem da sincronização diz quais.
- A página do PilOps mostra só os 10 últimos voos. Quando o site fica muito tempo sem coleta, a extensão busca os anteriores na lista completa da companhia.
- Com o site ou as vagas parados há 6 horas, a extensão avisa o admin.

Só a conta que vê as barras na aba Vagas do PilOps atualiza `vagas.json`. As outras contas de admin atualizam o resto.

## O que é público

A publicação sai de uma lista fixa de campos em `coletor/publicacao.mjs`. Receita, combustível e carga de cada voo, preço de ofertas, aluguel das vagas e voos em andamento não entram. O histórico com P$ existe só cifrado, em `reservado.json`.

O site publica o consumo real (`fuelStats`): a mediana do combustível de cada rota e modelo, só em grupos com 3 voos ou mais e com valores arredondados. Assim, o combustível exato de um voo não aparece.

O comparador de rotas e cargas mostra toda a frota na rota escolhida: tempo pelo histórico, combustível previsto pelo histórico da Vortex (gasto mediano na mesma rota e modelo; sem voos na rota, o lb/h medido do modelo × tempo; modelo que nunca voou usa o catálogo de `docs/combustivel.js`; sempre + 45 min de reserva; tanque e limite combinado do Mercado de Aeronaves do PilOps, lidos em 27/11/2026). Com ofertas coladas, cada cenário do cálculo projeta o lucro do voo. A renda estimada de cada avião, a carga sugerida oferta por oferta e o preenchimento da carga no PilOps ficam só na versão dos admins. O campo aceita a lista copiada direto do passo "Selecione carga & rota" do PilOps (cada oferta em linhas: passageiros ou Cargo, destino, P$, NM, LBS); ofertas para outro destino e as bloqueadas ficam de fora, e o resultado indica a posição das ofertas na lista. Abrir esse passo no PilOps cria um voo ativo para o avião: cancele o planejamento depois de copiar; se o piloto digitar outro limite, ele vale só no navegador dele.

Apagar um dado do site não o apaga das versões antigas no GitHub. Isso exige reescrever o histórico do repositório.

## Publicar mudanças no site

Edite os arquivos em `docs/`, rode `node --test tools/*.test.mjs`, faça o commit e `git push`. Ao mudar um `.js` ou `.css`, aumente o `?v=` dele em `index.html`. O GitHub Pages publica sozinho.

## Tempos pelo histórico do PilOps

O cálculo usa a mediana dos últimos **até 10 voos concluídos** lidos no PilOps para a mesma origem, destino e modelo de aeronave. A direção inversa e outros modelos não são misturados. Um único registro já serve de referência, com sua quantidade e a data do último voo visíveis. Durações inválidas, nulas, negativas ou superiores a 48 horas são ignoradas. Sem histórico válido, o tempo é identificado como estimativa de catálogo. Não se presume que a duração registrada seja tempo no ar ou de bloco.

Na coleta atual, LEMD → KRDU resulta em **8h45 no 787-10** e **8h27 no MD-11**, a partir dos registros de cada modelo. A referência é histórica e não garante o tempo do próximo voo. Planos somam os trechos individualmente e informam quando misturam PilOps e catálogo, inclusive na mensagem compartilhada. Os tempos acompanham a sincronização. Validação: `node --test tools/tempos.test.mjs tools/operacao.test.mjs`.

## Operação da semana e compartilhamento

A operação fica no início do planejador. A página dos pilotos não tem botão de edição: a operação é alterada em `docs/operacao.json` direto no GitHub. Uma conta com acesso de edição ao repositório pode alterar o título em português e inglês, as datas de início e fim (inclusive, no calendário de Brasília), a meta de voos e até cinco pares de origem/destino já cadastrados. Os trechos são numerados na ordem da seleção; uma sequência contínua também mostra o percurso completo em destaque. Ao salvar no GitHub, o Pages publica a seleção para todos. A sincronização de dados preserva esse arquivo.

O desafio considera os voos remunerados concluídos e lidos nas rotas em destaque dentro das datas configuradas. O **ranking semanal** conta voos remunerados concluídos em **todas as rotas cadastradas da Vortex** de segunda a domingo, pelo calendário de Brasília. O ranking vira automaticamente às segundas-feiras, inclusive com a página aberta, e usa os voos da última coleta. A variedade de rotas e depois a ordem alfabética desempatarão pilotos com o mesmo número de voos. As posições são consecutivas (1, 2, 3). Uma operação encerrada mantém seus resultados até a administração publicar a próxima.

Em uma rota ou plano, **Compartilhar voo/plano** abre uma mensagem editável em português e inglês. O piloto pode informar o nome, a aeronave e a situação do voo, copiar o texto e abrir o Discord da Vortex para publicar. O compartilhamento anuncia voos individuais. A duração estimada identifica a referência do histórico do PilOps ou do catálogo, inclusive quando combina ambas.

Validação da operação e da mensagem: `node --test tools/operacao.test.mjs`.

## Atividade dos pilotos em 30 dias

O contador da tabela de pilotos é independente do desafio semanal. A data inicial fica em `docs/atividade.json`, definida como **01/11/2026**. As janelas têm exatamente 30 dias inclusivos: 01 a 30/11, 01 a 30/12, 31/12 a 29/01 e assim por diante, pelo calendário de Brasília. A janela renova automaticamente, inclusive com a página aberta.

Conta os voos concluídos com duração positiva no histórico da companhia, incluindo traslados; não depende de receita nem da seleção atual de rotas. Somente pilotos no painel atual recebem o aviso: **zero voos registrados fica vermelho**, e pelo menos um retira o alerta. O prazo inclui o dia atual. O histórico continua guardado; só a contagem da janela se renova. A coleta é parcial, portanto ausência de registro pede confirmação do histórico e do ingresso antes de uma decisão de exclusão. Não há exclusão automática.

Validação: `node --test tools/atividade.test.mjs tools/operacao.test.mjs`.

## Observação

Os dados ficam públicos para quem tiver o link (não há login). Alcance e tempo de bloco são aproximações para triagem; combustível, carga e vento são decididos no PilOps/MSFS.
