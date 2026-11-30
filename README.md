# tabgasto — seu dinheiro, célula por célula

Um sistema simples para anotar entradas e saídas do jeito de uma planilha: uma aba por mês, totais automáticos, orçamento por categoria e um resumo do ano.
Funciona no navegador do computador e **no iPhone como um app** (com ícone na tela de início e funcionando sem internet).

**App publicado:** https://luizinnk.github.io/tabgasto/

## Como abrir no computador

**Jeito mais fácil:** dê dois cliques em `www/index.html`. Ele abre no navegador.

**Ou por um servidor local:**

```bash
npm run servir
```

Depois acesse http://localhost:5173.

## Instalar no iPhone

O iPhone não instala arquivos **APK**, que é o formato do Android. Há dois caminhos.

### Caminho 1 · App pela tela de início (recomendado)

Não precisa de Mac, Xcode nem conta de desenvolvedor, e não expira.

1. No iPhone, abra **https://luizinnk.github.io/tabgasto/** no **Safari**.
2. Toque em **Compartilhar** (o quadrado com a seta para cima) e depois em **Adicionar à Tela de Início** → **Adicionar**.
3. Pronto: o ícone do tabgasto aparece na tela de início. O app abre em tela cheia, com a tela de abertura verde, e **funciona sem internet** depois da primeira vez.
4. Abra pelo ícone e, no **sino**, toque em **Ativar notificações**.

### Como as atualizações chegam ao app

O app fica no GitHub Pages, no repositório `Luizinnk/tabgasto`: a branch `gh-pages` tem só o conteúdo da pasta `www`.
Depois de salvar mudanças (commit na `main`), publique a versão nova com:

```bash
npm run publicar
```

O iPhone pega a versão nova na próxima vez que o app abrir com internet.

Seus lançamentos **ficam só no iPhone**: nada é enviado para o site.
O endereço publicado só entrega o app "em branco", e cada aparelho guarda os próprios dados.
Para levar dados do computador para o iPhone (ou o contrário), use **Arquivo → Salvar backup** em um aparelho e **Restaurar backup** no outro.
No iPhone, exportar e fazer backup abrem a folha de compartilhar, onde você escolhe **Salvar em Arquivos**, AirDrop, WhatsApp etc.



### Caminho 2 · App nativo (App Store / Xcode)

Para gerar o app nativo do iPhone (arquivo IPA) é preciso:

- um Mac com **Xcode** instalado (gratuito na App Store; hoje ele não está instalado neste Mac);
- uma **Apple ID** para assinar o app.
  - Com a conta gratuita, o app instalado pelo cabo funciona por **7 dias** e depois precisa ser reinstalado.
  - Para TestFlight ou App Store é preciso o **Apple Developer Program** (US$ 99 por ano).

A pasta `www/` já está organizada para isso: ela pode virar um projeto iOS com o [Capacitor](https://capacitorjs.com) sem mudar o app.

## Marca

O guia completo está em `www/marca/index.html`, com logo, ícone, cores, tipografia e regras de uso.

- **Símbolo:** três células de planilha e uma moeda.
- **Cores:** Verde `#1A7F4B`, Floresta `#0D5533`, Lima Moeda `#D2F56E`.
- **Nome:** sempre em minúsculas, **tab**gasto, com "gasto" na cor de destaque.

Os arquivos (SVG e PNG), o ícone do app e as telas de abertura do iPhone são gerados por `scripts/gerar-marca.mjs`. Para refazer:

```bash
npm install
```

```bash
npm run marca
```

## Lançar com poucos cliques

Use os botões **− Novo gasto** e **+ Nova receita** no topo (ou as teclas **G** e **R**). Abre um painel em que quase tudo é clicando:

1. **Valor:** digite ou some com os botões **+1 +5 +10 +20 +50 +100**. Contas como `=10+15` também funcionam.
2. **Atalhos:** os lançamentos que você mais repete (ex.: "🚗 Uber 27,80"). Um clique preenche descrição, categoria, pagamento e valor.
3. **Categoria:** botões com ícone, com as mais usadas primeiro. Em **Receita** aparecem as categorias de entrada (Salário, Outras receitas…), e as demais ficam em **Mais**. **+ Nova** cria uma categoria.
4. **Pagamento:** Pix, Débito, Crédito, Dinheiro, Boleto, Transferência. A última forma usada já vem marcada.
5. **Parcelas** (só em gastos): **À vista**, **2x** … **12x** ou **Outro…** (até 48x).
   - Digite o **valor total**: o tabgasto divide e cria uma parcela por mês, como "Geladeira (3/10)".
   - Os centavos que sobram vão para a última parcela.
6. **Data:** **Hoje**, **Ontem** ou outra data. Se a data for futura, o lançamento entra como "não pago".
7. **Descrição** é opcional. Se ficar vazia, usa o nome da categoria.

**Adicionar** salva e fecha. **Salvar e lançar outro** salva e deixa o painel aberto para o próximo. Depois de salvar, dá para desfazer pelo aviso que aparece.
No celular, o painel sobe de baixo da tela e os botões de salvar ficam sempre visíveis.

## Como usar a planilha

- **Abas embaixo:** Jan a Dez são os meses do ano escolhido no topo (‹ 2026 ›). Tem também **Resumo** (o ano inteiro) e **Categorias**.
- **Digitar direto na planilha:** clique na linha **+** no fim e comece a digitar. A linha vira um lançamento e uma nova linha **+** aparece embaixo.
- **Colunas:** Data · Descrição · Categoria · Pagamento · Tipo (Saída/Entrada) · Valor · Pago · Fixo.
- **Contas na coluna Valor:** digite `=45,90+12`, `3*19,90` ou `=179,80/2`. O resultado é salvo e a fórmula fica guardada (a célula ganha um triângulo verde no canto).
- **Teclado:** `Enter` desce, `Shift+Enter` sobe, `↑ ↓` trocam de linha, `← →` trocam de coluna quando o cursor está na ponta do texto, `Tab` vai para a próxima célula.
- **Barra de fórmulas:** mostra a célula selecionada (ex.: `F3`) e o conteúdo, e dá para editar por ali também.
- **Colar do Excel ou Google Planilhas:** copie várias linhas na mesma ordem de colunas e cole em uma célula. As linhas são criadas automaticamente.
- **Autocompletar:** ao repetir uma descrição já usada (ex.: "Uber"), a categoria e a forma de pagamento são preenchidas sozinhas.
- **Ordenar:** clique no nome da coluna (clique de novo para inverter).
- **Filtrar:**
  - Use a busca no topo e o seletor **Ver:** (pendentes, atrasados, saídas, entradas, fixos ou parcelados).
  - A barra de status embaixo soma só o que está filtrado.
  - Tocar no indicador **A pagar** mostra só as contas pendentes.
- **Excluir:** passe o mouse na linha e clique em ×. Dá para desfazer pelo aviso que aparece.
  - Ao excluir uma parcela, o aviso também oferece **Excluir as outras** parcelas da mesma compra.

### Gastos fixos

Marque **Fixo** em contas que se repetem (aluguel, internet, academia…). No mês seguinte, clique em **↻ Repetir fixos** e elas são copiadas como "não pagas". Se já estiverem no mês, não duplica.

### Orçamento

Na aba **Categorias**, defina quanto quer gastar por mês em cada categoria. O painel ao lado da planilha mostra uma barra por categoria:

- azul: dentro do orçamento;
- amarelo ⚠: a partir de 80% do orçamento;
- vermelho ⚠: estourou.

Também dá para renomear, criar e excluir categorias. Uma categoria nova também pode ser criada direto na planilha, em **+ Nova categoria…**.

### Indicadores do topo

- **Entradas**
- **Saídas**, com a comparação com o mês anterior
- **Saldo do mês**
- **A pagar:** soma as saídas ainda não marcadas como pagas
- **Pode gastar por dia** (só no mês atual): quanto ainda dá para gastar por dia até o fim do mês sem passar do que entrou.
  - Também mostra a **previsão** de como o mês vai fechar, seguindo o ritmo dos seus gastos do dia a dia (sem contar fixos e parcelas).

## Avisos e notificações

O **sino** no topo junta tudo que precisa da sua atenção. O número nele conta os avisos importantes.

- ⏰ **Contas atrasadas** e 💸 **contas que vencem** nos próximos dias (você escolhe: no dia, 1, 2, 3, 5 ou 7 dias antes). Cada uma tem os botões **Paguei ✓** e **Ver**.
- 💵 **Receitas a receber** que já passaram da data.
- 📊 **Orçamento:** categoria com 80% ou mais do limite, ou estourada.
- 📉 **Previsão:** quando, no ritmo atual, o mês vai fechar no vermelho.
- ↻ **Contas fixas** do mês passado que ainda não foram repetidas, com o botão **Repetir agora**.
- 💾 **Backup:** lembra a cada 30 dias, porque seus dados ficam só no aparelho.

### Notificações no celular e no computador

No sino, toque em **🔔 Ativar notificações** e permita.

- **iPhone:** funciona com o app **instalado na tela de início** (iOS 16.4 ou mais novo).
- O tabgasto avisa das contas **uma vez por dia**, do orçamento quando uma categoria muda de situação e do backup uma vez por mês. São no máximo 2 notificações por vez.
- O ícone do app mostra um **número** com as contas atrasadas ou que vencem hoje e os orçamentos estourados.
- **Limite importante:** como seus dados não saem do aparelho, as notificações aparecem **quando você abre o tabgasto** (ou enquanto ele está aberto). Não há servidor para mandar avisos com o app fechado.

### Lembretes no Calendário (funcionam com o app fechado)

No sino, toque em **Adicionar ao Calendário**. O tabgasto gera um arquivo `.ics` com:

- cada conta a pagar daqui para frente;
- cada conta **fixa** como um lembrete que se repete todo mês.

O Calendário avisa às **9h da véspera** e às **9h do dia**.

- No iPhone, escolha **Calendário** na folha de compartilhar, ou salve em Arquivos e toque no arquivo.
- Exporte de novo quando lançar contas novas.

## Onde ficam os dados

Ficam salvos **no próprio navegador** (localStorage) e nada é enviado para a internet. Por isso:

- se você abrir em outro navegador ou computador, os dados não estarão lá;
- se limpar os dados de navegação, eles somem.

Use o menu **Arquivo** para se proteger:

| Opção | Para que serve |
|---|---|
| Exportar mês / ano (CSV) | Abrir no Excel ou no Google Planilhas (separado por `;`, com vírgula decimal) |
| Importar CSV | Trazer lançamentos de outra planilha ou extrato. Precisa das colunas **Data** e **Valor**; as outras (Descrição, Categoria, Pagamento, Tipo, Pago, Fixo) são opcionais. Lançamentos repetidos são ignorados. |
| Salvar backup (JSON) | Cópia completa (lançamentos, categorias e orçamentos) |
| Restaurar backup | Volta um backup salvo (substitui os dados atuais) |
| Carregar exemplo | Preenche o mês com dados fictícios para testar |
| Apagar todos os dados | Começa do zero |

> Dica: faça um **backup de vez em quando** e guarde o arquivo em uma nuvem (Drive, iCloud etc.).

Ao importar um extrato **sem** coluna "Tipo", valores negativos viram saídas e positivos viram entradas (se só houver um sinal, tudo vira saída).

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `www/index.html` | Estrutura da página e os ajustes para o iPhone (ícone, tela de abertura) |
| `www/styles.css` | Visual de planilha (claro e escuro, conforme o sistema) |
| `www/app.js` | Toda a lógica: lançamentos, cálculos, gráfico, importação e exportação |
| `www/sw.js` | Deixa o app abrir sem internet |
| `www/manifest.webmanifest` | Nome, ícones e cores do app instalado |
| `www/marca/` | Guia da marca, logos e ícone em alta resolução |
| `www/icons/` | Ícones e telas de abertura do iPhone |
| `scripts/gerar-marca.mjs` | Gera todos os arquivos da marca |
