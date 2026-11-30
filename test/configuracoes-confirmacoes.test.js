"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

/*
 * OS DOIS PAINÉIS DE CONFIRMAÇÃO DAS CONFIGURAÇÕES
 *
 * "Excluir minha conta" e "Sair da conta" eram dois interruptores
 * independentes, cada um olhando só o seu próprio painel. Abrir um não fechava
 * o outro, e os dois ficavam no ar juntos — "Sim, sair" e "Excluir tudo"
 * encostados na tela do celular.
 *
 * O que a medição encontrou além do relatado: o campo EXCLUIR não era limpo ao
 * fechar. Quem digitava a palavra, desistia no Cancelar e reabria o painel
 * encontrava o campo JÁ PREENCHIDO — a um toque de apagar a conta e todos os
 * dados sem ter escrito nada naquela abertura.
 *
 * Isto só se prova com o aplicativo no ar: o estado mora no DOM, e o conserto é
 * sobre quem apaga o que de quem. Tudo roda num viewport de celular, porque é
 * onde os dois painéis se encostam e porque voltarMenuGestao() se comporta
 * diferente abaixo de 900 px.
 *
 * Nenhuma conta é excluída: o dublê do Supabase REGISTRA a invocação de
 * "excluir-conta" e devolve erro, sem executar nada. Não há rede.
 */

let chromium = null;
let devices = null;
try {
  ({ chromium, devices } = require("playwright"));
} catch (e) { /* sem navegador */ }

const RAIZ = path.join(__dirname, "..");
const TIPOS = {
  ".html": "text/html; charset=utf-8", ".js": "application/javascript",
  ".css": "text/css", ".webp": "image/webp", ".png": "image/png",
  ".json": "application/json", ".svg": "image/svg+xml", ".ico": "image/x-icon",
};

function servidorDoRepo() {
  const app = http.createServer((req, res) => {
    const alvo = path.join(RAIZ, new URL(req.url, "http://x").pathname);
    if (!alvo.startsWith(RAIZ) || !fs.existsSync(alvo) || fs.statSync(alvo).isDirectory()) {
      res.writeHead(404); return res.end();
    }
    res.writeHead(200, { "Content-Type": TIPOS[path.extname(alvo)] || "text/plain", "Cache-Control": "no-store" });
    res.end(fs.readFileSync(alvo));
  });
  return {
    ouvir: () => new Promise((ok) => app.listen(0, "127.0.0.1", () => ok(app.address().port))),
    fechar: () => new Promise((ok) => app.close(ok)),
  };
}

/* O registro vai para o sessionStorage porque "Sim, sair" navega para o
   login.html: uma variável de janela morreria na troca de página, e o
   sessionStorage atravessa a navegação de mesma origem. É assim que se afirma
   com segurança que a saída NÃO dispara exclusão. */
function dubleDoSupabase() {
  const anotar = (chave, valor) => {
    try {
      const atual = JSON.parse(sessionStorage.getItem(chave) || "[]");
      atual.push(valor);
      sessionStorage.setItem(chave, JSON.stringify(atual));
    } catch (e) { /* modo privado */ }
  };
  const th = (fn) => {
    const c = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "single", "maybeSingle",
      "in", "gte", "lte", "lt", "gt", "is", "not", "or", "filter", "range"]) c[m] = () => c;
    c.then = (a, b) => Promise.resolve().then(fn).then(a, b);
    c.catch = (f) => Promise.resolve().then(fn).catch(f);
    c.finally = (f) => Promise.resolve().then(fn).finally(f);
    return c;
  };
  const vazio = () => th(() => ({ data: [], error: null }));
  window.supabase = {
    createClient: () => ({
      from: () => ({ select: vazio, insert: vazio, update: vazio, delete: vazio, upsert: vazio }),
      rpc: () => th(() => ({ data: null, error: null })),
      auth: {
        getSession: async () => ({ data: { session: { user: { id: "u", email: "produtor@teste.com", user_metadata: {} } } } }),
        getUser: async () => ({ data: { user: { id: "u", email: "produtor@teste.com", user_metadata: {} } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: async () => { anotar("__signOut", 1); return {}; },
      },
      // REGISTRA e devolve erro. Nada é executado, nenhuma conta é excluída.
      functions: {
        invoke: async (nome) => {
          anotar("__invoke", nome);
          return { data: null, error: { message: "dublê: nada foi executado" } };
        },
      },
      channel: () => ({ on: () => ({ subscribe: () => {} }), subscribe: () => {} }),
    }),
  };
  window.Chart = function () { return { destroy() {}, update() {} }; };
}

test("configurações: um painel de confirmação por vez",
  { skip: chromium ? false : "playwright não instalado", timeout: 120000 }, async (t) => {
    const s = servidorDoRepo();
    const porta = await s.ouvir();
    t.after(() => s.fechar());
    const navegador = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"],
    });
    t.after(() => navegador.close());
    const BASE = `http://127.0.0.1:${porta}`;
    // Celular de verdade: é onde os dois painéis se encostam.
    const ctx = await navegador.newContext(devices["Pixel 7"]);
    const pg = await ctx.newPage();
    await pg.addInitScript(dubleDoSupabase);
    await pg.route("**://*/**", (r) => (r.request().url().startsWith(BASE)
      ? r.continue()
      : r.fulfill({ status: 200, contentType: "application/javascript", body: "/* fora do ar */" })));

    const erros = [];
    pg.on("pageerror", (e) => erros.push(String(e)));
    await pg.goto(`${BASE}/app/index.html`, { waitUntil: "load" });
    await pg.waitForFunction(() => typeof window.abrirConfiguracoes === "function");

    // A caixa que pede nome e telefone cobre a tela e tem botão .botao-salvar.
    const limpar = () => pg.evaluate(() => {
      window._talvezPedirContato = () => {};
      document.querySelectorAll("#ct-fundo, .ct-fundo, #splash, .splash").forEach((e) => e.remove());
    });

    const abrirConfig = async () => {
      await pg.evaluate(() => window.abrirConfiguracoes());
      await pg.waitForSelector("#cfg-excluir-confirm", { state: "attached" });
      await limpar();
    };

    /* Clique por programa, não por coordenada: qualquer aviso flutuante do app
       faria o clique com teste de acerto falhar por motivo alheio ao que está
       sendo medido. O que importa aqui é qual função o botão chama. */
    const tocar = async (seletor) => {
      await limpar();
      await pg.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) throw new Error("não achei " + sel);
        el.click();
      }, seletor);
      await pg.waitForTimeout(50);
    };

    const estado = () => pg.evaluate(() => {
      const aberto = (id) => {
        const e = document.getElementById(id);
        return !!e && e.style.display !== "none" && e.offsetParent !== null;
      };
      const inp = document.getElementById("cfg-excluir-input");
      return { sair: aberto("cfg-sair-confirm"), excluir: aberto("cfg-excluir-confirm"), campo: inp ? inp.value : null };
    });

    const BTN_SAIR = ".cfg-item-sair";
    const BTN_EXCLUIR = ".cfg-excluir-link";
    const CANCELAR_SAIR = "#cfg-sair-confirm .cfg-sair-cancelar";
    const CANCELAR_EXCLUIR = "#cfg-excluir-confirm .cfg-sair-cancelar";
    const EXCLUIR_TUDO = "#cfg-excluir-confirm .cfg-sair-confirmar";
    const CONFIRMAR_SAIR = "#cfg-sair-confirm .cfg-sair-confirmar";

    const registro = (chave) => pg.evaluate((k) => JSON.parse(sessionStorage.getItem(k) || "[]"), chave);
    const zerarRegistro = () => pg.evaluate(() => { sessionStorage.removeItem("__invoke"); sessionStorage.removeItem("__signOut"); });

    await t.test("recém-abertas, nenhum painel está no ar", async () => {
      await abrirConfig();
      assert.deepEqual(await estado(), { sair: false, excluir: false, campo: "" });
    });

    await t.test("abrir a exclusão e depois a saída fecha a exclusão", async () => {
      // É a reprodução do relato, na ordem relatada.
      await abrirConfig();
      await tocar(BTN_EXCLUIR);
      assert.deepEqual(await estado(), { sair: false, excluir: true, campo: "" });
      await tocar(BTN_SAIR);
      assert.deepEqual(await estado(), { sair: true, excluir: false, campo: "" },
        "os dois ficavam abertos juntos");
    });

    await t.test("abrir a saída e depois a exclusão fecha a saída", async () => {
      await abrirConfig();
      await tocar(BTN_SAIR);
      assert.deepEqual(await estado(), { sair: true, excluir: false, campo: "" });
      await tocar(BTN_EXCLUIR);
      assert.deepEqual(await estado(), { sair: false, excluir: true, campo: "" });
    });

    await t.test("o Cancelar de cada painel fecha os dois e zera o campo", async () => {
      await abrirConfig();
      await tocar(BTN_EXCLUIR);
      await pg.fill("#cfg-excluir-input", "EXCLUIR");
      await tocar(CANCELAR_EXCLUIR);
      assert.deepEqual(await estado(), { sair: false, excluir: false, campo: "" },
        "o campo continuava escrito EXCLUIR depois do Cancelar");

      await tocar(BTN_SAIR);
      await tocar(CANCELAR_SAIR);
      assert.deepEqual(await estado(), { sair: false, excluir: false, campo: "" });
    });

    await t.test("a palavra não atravessa aberturas do painel", async () => {
      /* O caso mais perigoso que a medição encontrou, e que não estava no
         relato: digitar EXCLUIR, desistir, reabrir — e o campo vinha
         preenchido. Um toque em "Excluir tudo" e a conta ia embora sem a
         pessoa ter escrito nada naquela abertura. */
      await abrirConfig();
      await tocar(BTN_EXCLUIR);
      await pg.fill("#cfg-excluir-input", "EXCLUIR");
      await tocar(CANCELAR_EXCLUIR);
      await tocar(BTN_EXCLUIR);
      assert.equal((await estado()).campo, "", "o campo voltou preenchido");

      await zerarRegistro();
      await tocar(EXCLUIR_TUDO);
      await pg.waitForTimeout(200);
      assert.deepEqual(await registro("__invoke"), [],
        "com o campo vazio, Excluir tudo não pode chamar nada");
    });

    await t.test("fechar pelo interruptor também zera o campo", async () => {
      await abrirConfig();
      await tocar(BTN_EXCLUIR);
      await pg.fill("#cfg-excluir-input", "EXCLUIR");
      await tocar(BTN_EXCLUIR);          // segundo toque fecha
      assert.deepEqual(await estado(), { sair: false, excluir: false, campo: "" });
      await tocar(BTN_EXCLUIR);          // terceiro toque reabre
      assert.equal((await estado()).campo, "");
    });

    await t.test("voltar esvazia a tela, e reabrir as configurações nasce limpo", async () => {
      /* Não há limpeza explícita no Voltar: voltarMenuGestao() esvazia o
         #area-gestao e abrirConfiguracoes() redesenha a tela inteira. O teste
         prende essa propriedade estrutural, para que ninguém a perca ao mexer
         na navegação — é ela que dispensa código de limpeza ali. */
      await abrirConfig();
      await tocar(BTN_EXCLUIR);
      await pg.fill("#cfg-excluir-input", "EXCLUIR");
      await tocar(".cfg-wrap > .botao-voltar-form");
      assert.equal(
        await pg.evaluate(() => !!document.getElementById("cfg-excluir-confirm")), false,
        "o painel sobreviveu ao Voltar");
      await abrirConfig();
      assert.deepEqual(await estado(), { sair: false, excluir: false, campo: "" });
    });

    await t.test("palavra errada não chama a exclusão; a certa chama", async () => {
      await abrirConfig();
      await tocar(BTN_EXCLUIR);
      for (const texto of ["", "EXCLUI", "APAGAR", "excluir tudo", "EXCLUIRR"]) {
        await zerarRegistro();
        await pg.fill("#cfg-excluir-input", texto);
        await tocar(EXCLUIR_TUDO);
        await pg.waitForTimeout(150);
        assert.deepEqual(await registro("__invoke"), [], `"${texto}" não devia chamar nada`);
      }
      // Minúsculas e espaços em volta são aceitos de propósito: trim() +
      // toUpperCase(). Quem digita "excluir" quis dizer EXCLUIR. Caracterizado
      // aqui para que a tolerância seja escolha, e não acidente.
      for (const texto of ["EXCLUIR", "excluir", "  EXCLUIR  ", "Excluir"]) {
        await zerarRegistro();
        await pg.fill("#cfg-excluir-input", texto);
        await tocar(EXCLUIR_TUDO);
        await pg.waitForFunction(() => sessionStorage.getItem("__invoke"), null, { timeout: 5000 });
        assert.deepEqual(await registro("__invoke"), ["excluir-conta"], `"${texto}" devia chamar`);
      }
    });

    await t.test("com o painel fechado, a exclusão não roda nem chamada na mão", async () => {
      /* Segundo cadeado. A palavra é o primeiro; este fecha o caminho de quem
         chega à função sem o painel no ar — console, atalho, ou um botão que
         um dia seja movido para fora do painel. Operação sem volta merece dois. */
      await abrirConfig();
      await zerarRegistro();
      await pg.evaluate(() => {
        document.getElementById("cfg-excluir-input").value = "EXCLUIR";
        document.getElementById("cfg-excluir-confirm").style.display = "none";
        return window.excluirMinhaConta(null);
      });
      await pg.waitForTimeout(250);
      assert.deepEqual(await registro("__invoke"), []);
    });

    await t.test("sair da conta encerra a sessão e não toca na exclusão", async () => {
      await abrirConfig();
      await tocar(BTN_SAIR);
      await zerarRegistro();
      await tocar(CONFIRMAR_SAIR);
      // sairUsuario() termina em location.replace("login.html"): o registro
      // atravessa a navegação pelo sessionStorage.
      await pg.waitForFunction(() => sessionStorage.getItem("__signOut"), null, { timeout: 10000 });
      assert.deepEqual(await registro("__signOut"), [1]);
      assert.deepEqual(await registro("__invoke"), [], "a saída não pode chamar a exclusão");
    });

    assert.deepEqual(erros, [], "o app lançou erro no console");
  });

/* ─── A FIAÇÃO, LIDA NO ARQUIVO ────────────────────────────────────────────
   Barato e direto ao ponto: garante que ninguém devolva aos botões o
   display='none' solto que causou o defeito, deixando o painel vizinho e o
   campo de fora.                                                           */

test("configurações: nenhum botão mexe no painel por fora de _cfgConfirmar", () => {
  const fonte = fs.readFileSync(path.join(RAIZ, "app", "script.js"), "utf8");
  const trecho = fonte.slice(
    fonte.indexOf('<div id="cfg-sair-confirm"'),
    fonte.indexOf('<button class="botao-voltar-form" style="margin-top:14px" onclick="voltarMenuGestao()">'),
  );
  assert.ok(trecho.length > 200, "não achei o bloco dos dois painéis");
  assert.equal(/cfg-(sair|excluir)-confirm'\)\.style\.display/.test(trecho), false,
    "um botão voltou a esconder o painel direto, sem passar por _cfgConfirmar");
  assert.equal((trecho.match(/_cfgConfirmar\(null\)/g) || []).length, 2,
    "os dois Cancelar têm de fechar pelo mesmo lugar");
});
