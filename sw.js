/*!
 * WA Aqua Gestão — service worker
 * Copyright © 2026 Matheus. Todos os direitos reservados / All rights reserved.
 *
 * O que ele faz:
 *  1. Habilita o botão "Instalar" no computador (Chrome/Edge) e permite
 *     empacotar o app para a Play Store.
 *  2. Dá resistência offline: se a internet cair, o app abre com a última
 *     versão que passou por aqui em vez de dar tela de erro.
 *
 * REGRA DE OURO — REDE SEMPRE PRIMEIRO.
 * Este arquivo NUNCA pode servir código velho quando há internet. As
 * atualizações do sistema chegam por deploy no GitHub Pages, e um service
 * worker "cache primeiro" seguraria a versão antiga no aparelho do cliente
 * por tempo indeterminado. Por isso toda requisição tenta a rede antes; o
 * que está guardado só entra em cena quando a rede falha.
 *
 * PARA DESLIGAR TUDO (se um dia der problema):
 *  1. Troque o corpo do "fetch" abaixo por nada (apague o listener).
 *  2. Publique. Como o navegador rebusca o sw.js a cada navegação, em uma
 *     visita todos os aparelhos param de usar cache.
 */

// Trocar este nome faz o "activate" apagar o cache antigo sozinho. A REGRA:
// mude aqui a cada publicacao, sem excecao. Trocar o nome muda o sw.js, que
// reinstala, limpa o que estava guardado e re-guarda os arquivos novos — e a
// abertura offline nunca serve codigo velho.
//
// (O comentario antigo mandava copiar a versao do script.js. Nao serve: tem
// publicacao que mexe so no CSS e nao bumpa o script.js, e ai o cache ficaria
// parado. A data da publicacao, com uma letra pra desempatar, basta.)
const CACHE = "waaqua-20261210-tela-cobranca";

// Guardados já na instalação, para a primeira abertura sem internet funcionar.
// Sem "?v=" de propósito: a busca de reserva ignora a query (ver ignoreSearch).
// Caminhos ABSOLUTOS: este arquivo mora na raiz, mas guarda coisas de duas
// pastas diferentes (a página de vendas e o sistema, em /app). Com caminho
// relativo, "/app/..." seria resolvido errado.
const ESSENCIAIS = [
  // Página de vendas (a raiz do site)
  "/",
  "/index.html",
  "/style.css",
  // O sistema
  "/login.html",      // a ponte da raiz: e o endereco que os atalhos
                      // antigos abrem, e sem ela no precache quem instalou
                      // antes de 21/08 nao abre o app sem internet
  "/app/login.html",
  "/app/index.html",
  "/app/imprimir.html",   // página de impressão aberta no navegador quando o
                          // app está instalado (o iPhone não imprime de lá)
  "/app/styles/01-base-e-painel.css",
  "/app/styles/02-viveiros-e-formularios.css",
  "/app/styles/03-tema-custos-e-crescimento.css",
  "/app/styles/04-configuracoes.css",
  "/app/styles/05-financeiro.css",
  "/app/styles/06-viveiro-e-relatorios.css",
  "/app/styles/07-planos-e-complementos.css",
  "/app/styles/90-desktop.css",
  "/app/assets/fundo-login.webp",  // arte de fundo da tela de entrada
  "/app/assets/viveiro.webp",      // desenho do viveiro no cabecalho
  // As artes das telas. Entraram depois e tinham ficado de fora: sem elas
  // aqui, abrir "Simular venda" ou "Relatorios" offline mostrava os botoes
  // com o quadrado vazio no lugar do desenho. Juntas nao chegam a 20 KB.
  "/app/assets/sim-vender.webp",
  "/app/assets/sim-projetar.webp",
  "/app/assets/sim-comparativo.webp",
  "/app/assets/rel-topo.webp",
  "/app/assets/rel-ciclo.webp",
  "/app/assets/rel-geral.webp",
  "/app/assets/icone-produto-saco.webp",
  "/app/assets/icone-produto-bombona.webp",
  "/app/styles/91-natal.css",   // enfeite de dezembro; o par deles some
  "/app/natal.js",              // do caminho sozinho fora do mês
  "/app/styles/93-cobranca.css",
  "/app/styles/92-home.css",    // tela inicial do celular
  "/app/styles/93-custos.css",  // as duas telas de Custos
  "/app/styles/94-viveiros.css",// a lista de viveiros
  "/app/styles/95-viveiro.css", // a tela de um viveiro
  "/app/styles/96-cadastro-viveiro.css", // cadastrar viveiro
  "/app/styles/97-boletos.css",  // a tela de boletos
  "/app/styles/98-grafico.css", // a curva de crescimento
  // Estas duas ficaram de fora quando foram criadas, e offline as telas de
  // Mercado e Financeiro abriam SEM ESTILO — o conteúdo todo lá, empilhado
  // cru. A lista de precache não se atualiza sozinha: folha nova pede linha
  // nova aqui, e é a única forma de o app abrir inteiro sem internet.
  "/app/styles/99-mercado.css",      // a faixa de preços e a tabela parada
  "/app/styles/100-financeiro-v2.css", // a reforma do Financeiro
  "/app/script.js",   // o cérebro do app: sem ele no precache, a PRIMEIRA
                      // abertura offline carregava a casca sem funcionar.
                      // Continua rede-primeiro; isto é só a reserva offline.
  "/app/manifest.json",
  "/logo-wa.webp",
  // Comuns
  "/icon-192.png",
  "/favicon.ico",
  "/favicon-96.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/privacidade.html",
];

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches.open(CACHE)
      // Um a um, e não addAll: o addAll desiste de TUDO se um único arquivo
      // falhar, e aí a instalação inteira ia por água abaixo por causa de um
      // ícone que não baixou.
      .then((c) => Promise.allSettled(ESSENCIAIS.map((u) => c.add(u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((chaves) => Promise.all(chaves.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// O que este service worker tem permissão de tocar.
function podeCuidar(req) {
  if (req.method !== "GET") return false;
  let url;
  try { url = new URL(req.url); } catch (e) { return false; }
  // Supabase (banco, login) e as bibliotecas do CDN passam direto, sem cache.
  if (url.origin !== self.location.origin) return false;
  // Painel administrativo sempre direto da rede — ele não tem "?v=" para
  // furar cache e é a última tela onde alguém quer ver dado velho.
  if (url.pathname.startsWith("/ch2")) return false;
  if (url.pathname.endsWith("/sw.js")) return false;
  // Verificação do Google e Digital Asset Links: são perguntas que o Google faz
  // ao SERVIDOR. Uma cópia guardada poderia responder por um arquivo que já não
  // existe mais — melhor deixar passar direto, sempre.
  if (/^\/google[0-9a-f]+\.html$/.test(url.pathname)) return false;
  if (url.pathname.startsWith("/.well-known/")) return false;
  // Mesma coisa para o que o Google lê para montar o resultado da busca.
  if (url.pathname === "/robots.txt" || url.pathname === "/sitemap.xml") return false;
  if (url.pathname === "/favicon.ico") return false;
  return true;
}

// A página em si (a navegação, ou qualquer .html).
function ehPagina(req) {
  if (req.mode === "navigate") return true;
  try { return /\.html$/.test(new URL(req.url).pathname); } catch (e) { return false; }
}

/*
 * REDE PRIMEIRO DE VERDADE.
 *
 * Um fetch(req) comum obedece a REGRA DE OURO só pela metade: ele sai daqui,
 * mas o navegador tem uma despensa própria no caminho, e o GitHub Pages manda
 * cada página com um bilhete de 10 minutos de validade (Cache-Control:
 * max-age=600). Dentro desses 10 minutos o navegador responde da despensa dele
 * sem chegar no servidor — e o "rede primeiro" entregava a casca velha.
 *
 * Isso não estragava só a página: a casca é quem diz quais arquivos carregar
 * (script.js?v=..., css?v=...). Casca velha pede os ?v= velhos, que estão
 * todos guardados, e o app inteiro fica na versão anterior com a nova no ar.
 * Era o "publiquei mas não chegou".
 *
 * O no-store vale SÓ pra página, que é justamente o arquivo sem "?v=" pra se
 * virar sozinho. Os versionados mudam de endereço a cada publicação, então
 * ali a despensa do navegador é amiga: desligar só faria baixar tudo à toa.
 *
 * Prova: test/sw-rede-primeiro.test.js sobe um servidor com os mesmos
 * cabeçalhos do GitHub Pages e falha se a publicação não chegar no cliente.
 */
function buscarNaRede(req) {
  if (!ehPagina(req)) return fetch(req);
  return fetch(req.url, { cache: "no-store", credentials: "same-origin" })
    .then((resposta) => {
      // Navegação não aceita resposta vinda de redirecionamento. Como pedimos
      // pela URL, e não pelo Request original, remontamos nesse caso — senão a
      // página simplesmente não abre.
      if (!resposta.redirected) return resposta;
      return resposta.blob().then((corpo) => new Response(corpo, {
        status: resposta.status,
        statusText: resposta.statusText,
        headers: resposta.headers,
      }));
    });
}

/*
 * A melhor cópia guardada para este pedido.
 *
 * ignoreSearch é o detalhe que faz isto conviver com o "?v=" das atualizações:
 * sem ele, o script.js guardado como "?v=20260820b" nunca serviria de reserva
 * depois do deploy seguinte, e o app quebraria a cada publicação.
 */
async function reservaGuardada(req) {
  const guardado = await caches.match(req, { ignoreSearch: true });
  if (guardado) return guardado;

  if (req.mode === "navigate") {
    // Devolve a tela mais próxima do que a pessoa pediu: quem tentou abrir o
    // sistema quer o sistema, não a página de vendas.
    const noApp = new URL(req.url).pathname.startsWith("/app");
    const alvos = noApp
      ? ["/app/login.html", "/app/index.html", "/index.html"]
      : ["/index.html", "/app/login.html"];
    for (const a of alvos) {
      const g = await caches.match(a, { ignoreSearch: true });
      if (g) return g;
    }
  }
  return null;
}

/*
 * DESENHO GUARDADO É DESENHO PRONTO.
 *
 * A REGRA DE OURO — rede sempre primeiro — existe por causa do CÓDIGO: casca,
 * script e CSS não podem chegar velhos no aparelho do cliente. Desenho não é
 * código, e aplicar a mesma regra nele só custa.
 *
 * O custo foi MEDIDO, não suposto. Com a rede estrangulada no próprio servidor
 * (o estrangulamento do DevTools não serve: o service worker roda em outra
 * thread e escapa dele), num 4G ruim, abrindo "Simular venda" pela segunda vez
 * na mesma sessão:
 *
 *     sim-vender.webp       transferido 0 B   ->   209 ms
 *     sim-projetar.webp     transferido 0 B   ->   210 ms
 *     sim-comparativo.webp  transferido 0 B   ->   210 ms
 *
 * Zero byte transferido e ainda assim 210ms: o arquivo JÁ estava guardado, mas
 * o fetch daqui saía para o servidor antes de olhar a despensa. O botão nascia
 * com o quadrado vazio toda vez.
 *
 * Então imagem e fonte do próprio site respondem da cópia guardada primeiro.
 *
 * POR QUE ISTO NÃO PODE SERVIR DESENHO VELHO:
 *  - a busca é EXATA, com o "?v=" e tudo. Trocar o desenho é trocar o "?v=",
 *    e um "?v=" novo é outro endereço, que não está guardado e cai na rede.
 *    (É por isso que não uso ignoreSearch aqui, ao contrário da reserva
 *    offline lá embaixo: ali o objetivo é achar qualquer coisa que sirva;
 *    aqui é não achar nada além da versão pedida.)
 *  - o nome do CACHE muda a cada publicação e o "activate" apaga o anterior
 *    inteiro, então nada sobrevive a um deploy.
 *
 * Na PRIMEIRA vez de cada desenho ainda há uma ida à rede. Quem paga essa ida
 * é o _aquecerArtes() do app, que busca as artes no tempo ocioso depois que a
 * tela já está no ar — e é por isso que as duas coisas são uma só: sem esta
 * parte o aquecimento não adiantava nada (o fetch daqui rebuscava de qualquer
 * jeito), e sem o aquecimento esta parte só ajudaria da segunda tela em diante.
 */
function ehDesenho(req) {
  if (req.destination === "image" || req.destination === "font") return true;
  try {
    return /\.(webp|png|jpe?g|gif|svg|ico|woff2?)$/i.test(new URL(req.url).pathname);
  } catch (e) { return false; }
}

async function desenhoGuardadoPrimeiro(req) {
  const guardado = await caches.match(req);      // exata: ver o comentário acima
  if (guardado) return guardado;
  try {
    const resposta = await fetch(req);
    if (resposta && resposta.ok && resposta.type === "basic") {
      const copia = resposta.clone();
      /* AGUARDA a gravação antes de responder.
         Solto, como era, a resposta voltava antes de o desenho estar guardado:
         um segundo pedido do MESMO desenho, feito nesse intervalo, não achava
         nada no cache e ia à rede outra vez. Numa tela que abre vários
         desenhos de uma vez — e é o caso da tela inicial — isso é a promessa
         "desenho guardado não volta à rede" valendo só quando a máquina está
         rápida o bastante.
         Medido: atrasando esta gravação em 80 ms, três pedidos do mesmo
         desenho viravam três idas ao servidor. Com o await, uma só, com o
         mesmo atraso. Foi assim que o teste caiu na integração, numa máquina
         mais lenta que a de desenvolvimento, sem nada a ver com a mudança que
         estava sendo testada. */
      await caches.open(CACHE).then((c) => c.put(req, copia)).catch(() => {});
    }
    if (resposta && resposta.status >= 400) {
      const reserva = await reservaGuardada(req);
      if (reserva) return reserva;
    }
    return resposta;
  } catch (e) {
    // Sem rede: aqui sim vale qualquer versão guardada — um desenho da
    // publicação passada é melhor que um quadrado vazio.
    const reserva = await reservaGuardada(req);
    if (reserva) return reserva;
    throw e;
  }
}

self.addEventListener("fetch", (evento) => {
  const req = evento.request;
  if (!podeCuidar(req)) return; // deixa o navegador cuidar normalmente

  if (ehDesenho(req)) { evento.respondWith(desenhoGuardadoPrimeiro(req)); return; }

  evento.respondWith(
    buscarNaRede(req)
      .then(async (resposta) => {
        // Guarda uma cópia só do que veio certo e do próprio site.
        if (resposta && resposta.ok && resposta.type === "basic") {
          const copia = resposta.clone();
          caches.open(CACHE).then((c) => c.put(req, copia)).catch(() => {});
          return resposta;
        }

        /* ERRO DO SERVIDOR NÃO É FALHA DE REDE.
         *
         * Um 404 ou um 500 chegam como resposta normal: não caem no catch, e
         * iam direto para a tela. Durante a publicação no GitHub Pages existe
         * uma janela de alguns segundos em que o arquivo velho já saiu e o
         * novo ainda não entrou — e nela o produtor via a página de 404 do
         * GitHub, com o unicórnio, no lugar do app.
         *
         * A cópia guardada é a versão anterior. Versão anterior é pior que a
         * nova e MUITO melhor que um unicórnio: o app abre, funciona, e na
         * próxima vez já pega a nova.
         *
         * Se não houver cópia, devolve o erro como veio: um 404 de verdade,
         * de um endereço que não existe mesmo, tem de continuar sendo 404.
         */
        if (resposta && resposta.status >= 400) {
          const reserva = await reservaGuardada(req);
          if (reserva) return reserva;
        }
        return resposta;
      })
      .catch(async () => {
        const reserva = await reservaGuardada(req);
        if (reserva) return reserva;
        return new Response(
          "Sem conexão com a internet. Abra o app novamente quando o sinal voltar.",
          { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
        );
      })
  );
});
