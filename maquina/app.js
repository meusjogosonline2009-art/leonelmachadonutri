// Máquina do Nutri — área de membros (Supabase Auth + dados)
// Visual estilo Netflix: hero + fileiras + modal de detalhe.
var SUPA_URL = "https://bapvarlidnvqoaulwdok.supabase.co";
var SUPA_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJhcHZhcmxpZG52cW9hdWx3ZG9rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg3NjQyOTEsImV4cCI6MjExNDM0MDI5MX0.9aRMwIvlj2iROeQ8qV7-6DVvoOyRQLhdq6ys2fQhK2s";
var sb = window.supabase.createClient(SUPA_URL, SUPA_ANON);
var usuario = null, perfil = null, arquivosBucket = [], novidadeAtual = null;

function msg(id, texto, ok) {
  var el = document.getElementById(id);
  el.textContent = texto; el.className = "msg " + (ok ? "ok" : "erro");
  if (texto) setTimeout(function(){ el.className = "msg"; el.textContent = ""; }, 6000);
}
function marca() { return (perfil && perfil.nome_marca) ? perfil.nome_marca : "sua marca"; }
function comNome(t) { return (t || "").split("{nome}").join(marca()); }
function esc(s) { return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
function rolar(id, dir) {
  var el = document.getElementById(id);
  if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
}

function mostrarAba(qual) {
  document.getElementById("form-entrar").style.display = qual === "entrar" ? "block" : "none";
  document.getElementById("form-cadastrar").style.display = qual === "cadastrar" ? "block" : "none";
  document.getElementById("aba-entrar").className = qual === "entrar" ? "ativo" : "";
  document.getElementById("aba-cadastrar").className = qual === "cadastrar" ? "ativo" : "";
}

async function entrar() {
  var email = document.getElementById("login-email").value.trim();
  var senha = document.getElementById("login-senha").value;
  var r = await sb.auth.signInWithPassword({ email: email, password: senha });
  if (r.error) { msg("auth-msg", "Não consegui entrar: " + r.error.message, false); return; }
  iniciar(r.data.user);
}

async function cadastrar() {
  var nome = document.getElementById("cad-nome").value.trim();
  var email = document.getElementById("cad-email").value.trim();
  var senha = document.getElementById("cad-senha").value;
  var plano = document.getElementById("cad-plano").value;
  if (!nome || !email || senha.length < 6) { msg("auth-msg", "Preencha nome, e-mail e uma senha de pelo menos 6 caracteres.", false); return; }
  var r = await sb.auth.signUp({ email: email, password: senha, options: { data: { nome: nome } } });
  if (r.error) { msg("auth-msg", "Não consegui criar a conta: " + r.error.message, false); return; }
  if (r.data.user) {
    await sb.from("perfis").insert({ id: r.data.user.id, nome: nome, email: email, plano: plano, nome_marca: nome, cor: "#1E5631" });
  }
  if (r.data.session) { iniciar(r.data.user); }
  else { msg("auth-msg", "Conta criada! Confirme pelo e-mail que enviamos e depois entre por aqui.", true); mostrarAba("entrar"); }
}

async function sair() { await sb.auth.signOut(); location.reload(); }

async function iniciar(user) {
  usuario = user;
  var r = await sb.from("perfis").select("*").eq("id", user.id).maybeSingle();
  perfil = r.data;
  if (!perfil) {
    var nome = (user.user_metadata && user.user_metadata.nome) || "";
    var ins = await sb.from("perfis").insert({ id: user.id, nome: nome, email: user.email, plano: "vitalicio", nome_marca: nome, cor: "#1E5631" }).select().single();
    perfil = ins.data || { nome_marca: nome, plano: "vitalicio", cor: "#1E5631" };
  }
  document.getElementById("tela-auth").style.display = "none";
  document.getElementById("tela-painel").style.display = "block";
  aplicarPerfil();
  renderTudo();
  checarGuiaDestaque();
  ir("inicio");
  carregarBucket(); carregarNovidades(); carregarPedidos();
}

function aplicarPerfil() {
  document.getElementById("menu-marca").textContent = marca();
  document.getElementById("menu-plano").textContent = perfil.plano === "vitalicio" ? "Plano Vitalício" : "Plano Mensal";
  if (perfil.cor) document.documentElement.style.setProperty("--marca", perfil.cor);
  var avatar = document.getElementById("avatar-marca");
  avatar.style.background = perfil.cor || "#1E5631";
  avatar.textContent = (marca() || "M").trim().charAt(0).toUpperCase();
  document.getElementById("f-marca").value = perfil.nome_marca || "";
  document.getElementById("f-nome").value = perfil.nome || "";
  document.getElementById("f-cor").value = perfil.cor || "#1E5631";
  document.getElementById("f-cidade").value = perfil.cidade || "";
  document.getElementById("f-whats").value = perfil.whatsapp || "";
  document.getElementById("f-insta").value = perfil.instagram || "";
  document.getElementById("card-plano").innerHTML =
    "<h3>" + (perfil.plano === "vitalicio" ? "⭐ Plano Vitalício — R$ 399 único" : "Plano Mensal — R$ 99/mês") + "</h3>" +
    "<p>Conta: <strong>" + esc(perfil.email || usuario.email) + "</strong><br>Marca: <strong>" + esc(marca()) + "</strong></p>" +
    "<p style='margin-top:8px;font-size:.92rem;color:var(--muted)'>" +
    (perfil.plano === "vitalicio"
      ? "Você tem acesso para sempre à biblioteca, a todos os pacotes futuros e a 2 pedidos sob encomenda por mês."
      : "Sua assinatura dá acesso à biblioteca, ao pacote novo de cada mês e a 1 pedido sob encomenda por mês.") + "</p>";
  pintarHeroMarca();
}

async function salvarMarca() {
  var dados = {
    nome_marca: document.getElementById("f-marca").value.trim(),
    nome: document.getElementById("f-nome").value.trim(),
    cor: document.getElementById("f-cor").value,
    cidade: document.getElementById("f-cidade").value.trim(),
    whatsapp: document.getElementById("f-whats").value.trim(),
    instagram: document.getElementById("f-insta").value.trim()
  };
  var r = await sb.from("perfis").update(dados).eq("id", usuario.id);
  if (r.error) { msg("painel-msg", "Erro ao salvar: " + r.error.message, false); return; }
  Object.assign(perfil, dados); aplicarPerfil(); renderTudo();
  msg("painel-msg", "Marca salva! Suas capas e textos já estão com a sua identidade. 💚", true);
}

/* ---------- Cards / fileiras ---------- */
function temPdf(e) { return arquivosBucket.indexOf(e.slug + ".pdf") >= 0; }

function capaCard(e) {
  var selo = temPdf(e)
    ? "<span class='pill dourada selo-card'>PDF pronto</span>"
    : "<span class='pill producao selo-card'>PDF em produção</span>";
  return "<div class='capa-card' onclick='abrirEbook(\"" + e.slug + "\")'>" + selo +
    "<img alt='Capa " + esc(e.titulo) + "' src='" + (window.CAPAS[e.slug] || "") + "'>" +
    "<div class='info'><h3>" + esc(e.titulo) + "</h3></div></div>";
}

/* ---------- Biblioteca agrupada por tema (fileiras estilo Netflix) ---------- */
var ORDEM_GRUPOS = ["Caneta e GLP-1", "Glicemia, pressão e exames", "Marmitas e praticidade", "Intestino e digestão", "Mente, rotina e comportamento", "Mulher 40+, menopausa e 60+", "Família e crianças", "Proteína e cozinha prática", "Para a nutri: vender e atender"];
function bibliotecaAgrupada() {
  var html = "";
  ORDEM_GRUPOS.forEach(function(g) {
    var doGrupo = window.EBOOKS.filter(function(e){ return e.grupo === g; });
    if (!doGrupo.length) return;
    html += "<div class='cab-fileira'><h2>" + esc(g) + "</h2></div>" +
      "<div class='fileira fileira-secao'>" + doGrupo.map(capaCard).join("") + "</div>";
  });
  // Qualquer título sem grupo conhecido entra no fim, sem sumir da biblioteca
  var restantes = window.EBOOKS.filter(function(e){ return ORDEM_GRUPOS.indexOf(e.grupo) < 0; });
  if (restantes.length) {
    html += "<div class='cab-fileira'><h2>Mais títulos</h2></div>" +
      "<div class='fileira fileira-secao'>" + restantes.map(capaCard).join("") + "</div>";
  }
  return html;
}

function renderTudo() {
  // Prévia de capas com a marca (Minha Marca)
  document.getElementById("previa-capas").innerHTML = window.EBOOKS.slice(0, 4).map(function(e){
    return "<div class='capa-card' onclick='abrirEbook(\"" + e.slug + "\")'><img alt='' src='" + (window.CAPAS[e.slug] || "") + "'><div class='info'><h3>" + esc(e.titulo) + "</h3><p>por " + esc(marca()) + "</p></div></div>";
  }).join("");
  // Biblioteca (fileira da Início + seção completa agrupada por tema)
  var cards = window.EBOOKS.map(capaCard).join("");
  document.getElementById("row-ebooks").innerHTML = cards;
  document.getElementById("lista-ebooks").innerHTML = bibliotecaAgrupada();
  // Stories (fileira + lista completa)
  document.getElementById("row-stories").innerHTML = window.STORIES.map(function(s){
    return "<div class='mini-card' onclick='ir(\"stories\")'><span class='pill'>" + esc(s.tema) + "</span><p>" + esc(s.texto) + "</p><span class='abrir'>Ver e copiar ›</span></div>";
  }).join("");
  document.getElementById("lista-stories").innerHTML = window.STORIES.map(function(s, i){
    return "<div class='card'><span class='pill'>" + esc(s.tema) + "</span><div class='texto-copia' id='story-" + i + "'>" + esc(s.texto) + "</div>" +
      "<div class='acoes-card'><button class='btn verde pequeno' onclick='copiar(\"story-" + i + "\",this)'>Copiar texto</button>" +
      "<button class='btn pequeno' onclick='abrirEditor(\"story\"," + i + ")'>🎨 Criar arte</button></div></div>";
  }).join("");
  // Posts (fileira + lista completa)
  document.getElementById("row-posts").innerHTML = window.POSTS.map(function(p){
    return "<div class='mini-card' onclick='ir(\"posts\")'><h3>" + esc(p.titulo) + "</h3><p>" + esc(comNome(p.legenda)) + "</p><span class='abrir'>Ver e copiar ›</span></div>";
  }).join("");
  document.getElementById("lista-posts").innerHTML = window.POSTS.map(function(p, i){
    return "<div class='card'><h3>" + esc(p.titulo) + "</h3><div class='texto-copia' id='post-" + i + "'>" + esc(comNome(p.legenda)) + "</div>" +
      "<div class='acoes-card'><button class='btn verde pequeno' onclick='copiar(\"post-" + i + "\",this)'>Copiar legenda</button>" +
      "<button class='btn pequeno' onclick='abrirEditor(\"post\"," + i + ")'>🎨 Criar arte</button></div></div>";
  }).join("");
  // Funil (fileira + lista completa)
  document.getElementById("row-funil").innerHTML = window.FUNIL.map(function(f){
    return "<div class='passo-card' onclick='ir(\"funil\")'><span class='pill dourada'>" + esc(f.etapa) + "</span><p>" + esc(comNome(f.texto)) + "</p><span class='abrir'>Ver e copiar ›</span></div>";
  }).join("");
  document.getElementById("lista-funil").innerHTML = window.FUNIL.map(function(f, i){
    return "<div class='card'><span class='pill dourada'>" + esc(f.etapa) + "</span><div class='texto-copia' id='funil-" + i + "'>" + esc(comNome(f.texto)) + "</div>" +
      "<button class='btn verde pequeno' onclick='copiar(\"funil-" + i + "\",this)'>Copiar mensagem</button></div>";
  }).join("");
  // Kit de Consultório (biblioteca por queixa, com selo de entrega ao paciente)
  renderKit();
  // Calendário de postagem (Stories e Posts)
  var cal = calendarioHTML();
  var cs = document.getElementById("calendario-stories"); if (cs) cs.innerHTML = cal;
  var cp = document.getElementById("calendario-posts"); if (cp) cp.innerHTML = cal;
  pintarHeroMarca();
}

/* ---------- Kit de Consultório ---------- */
function kitCard(e) {
  var selo = temPdf(e)
    ? "<span class='pill dourada selo-card'>PDF pronto</span>"
    : "<span class='pill producao selo-card'>PDF em produção</span>";
  return "<div class='capa-card' onclick='abrirEbook(\"" + e.slug + "\")'>" + selo +
    "<img alt='Capa " + esc(e.titulo) + "' src='" + (window.CAPAS[e.slug] || "") + "'>" +
    "<div class='info'><h3>" + esc(e.titulo) + "</h3><p>🩺 Pode entregar ao paciente</p></div></div>";
}
function renderKit() {
  var el = document.getElementById("kit-grupos");
  if (!el || !window.KIT_CONSULTORIO) return;
  var porSlug = {};
  window.EBOOKS.forEach(function(e){ porSlug[e.slug] = e; });
  el.innerHTML = window.KIT_CONSULTORIO.map(function(g){
    var cards = g.slugs.map(function(s){ return porSlug[s] ? kitCard(porSlug[s]) : ""; }).join("");
    return "<div class='kit-grupo'><h3>" + esc(g.grupo) + "</h3><div class='grade'>" + cards + "</div></div>";
  }).join("");
}

/* ---------- Calendário de postagem ---------- */
function calendarioHTML() {
  var semanas = [
    { nome: "Semana 1 · Glicemia", dias: [
      ["Segunda", "Story do pack Glicemia (ordem dos alimentos)"],
      ["Terça", "Post pronto: “A ordem que você come muda sua glicemia”"],
      ["Quarta", "Story de rotina: monte seu almoço em voz alta"],
      ["Quinta", "Story do pack Glicemia (caminhada pós-almoço)"],
      ["Sexta", "Story-convite + follow-up do funil pra quem respondeu"]
    ]},
    { nome: "Semana 2 · Marmitas", dias: [
      ["Segunda", "Story do pack Marmitas (sistema 2+2+1)"],
      ["Terça", "Post pronto: “Marmita da semana em 2 horas”"],
      ["Quarta", "Story de rotina: bastidor do mercado ou da feira"],
      ["Quinta", "Story do pack Marmitas (erro nº 1 de quem começa)"],
      ["Sexta", "Story-convite + mensagem da Semana 2 da sequência de 4 semanas"]
    ]},
    { nome: "Semana 3 · Caneta", dias: [
      ["Segunda", "Story do pack Caneta (proteína primeiro)"],
      ["Terça", "Post pronto: “Usa caneta? As 4 regras de alimentação”"],
      ["Quarta", "Story de rotina: o que você ouviu hoje no consultório"],
      ["Quinta", "Story do pack Caneta (intestino preso)"],
      ["Sexta", "Story-convite + follow-up do funil"]
    ]},
    { nome: "Semana 4 · Pressão, intestino e 40+", dias: [
      ["Segunda", "Story do pack Pressão Alta (sal de ervas) ou Fermentados"],
      ["Terça", "Post pronto: “Pressão alta: 7 trocas” ou “Depois dos 40”"],
      ["Quarta", "Story de rotina: feche o dia com uma frase de acolhimento"],
      ["Quinta", "Story do pack Depois dos 40 (feijão sem inchar / doce planejado)"],
      ["Sexta", "Story-convite + mensagem da Semana 4 da sequência de 4 semanas"]
    ]}
  ];
  var html = "<div class='card calendario-card'><h3>📅 Calendário do mês — sua constância pronta</h3>" +
    "<p>Conteúdo do mês inteiro em uma tarde: 30 stories e 12 posts prontos, com o dia de cada um já marcado no calendário. Feito pra sua rotina de consultório: copiar, colar, postar. Dez minutos e o perfil continua vivo.</p>" +
    "<div class='cal-grid'>" + semanas.map(function(s){
      var linhas = s.dias.filter(function(d){ return d[1]; }).map(function(d){
        return "<div class='cal-linha'><span class='cal-dia'>" + d[0] + "</span><span>" + d[1] + "</span></div>";
      }).join("");
      return "<div class='cal-semana'><h4>" + s.nome + "</h4>" + linhas + "</div>";
    }).join("") + "</div></div>";
  return html;
}

/* ---------- Hero (pacote do mês) ---------- */
function pintarHeroMarca() {
  var el = document.getElementById("hero-marca");
  if (el && perfil) el.innerHTML = "Biblioteca de <strong>" + esc(marca()) + "</strong> · " + (perfil.plano === "vitalicio" ? "Plano Vitalício" : "Plano Mensal");
}
function acharEbook(titulo) {
  titulo = (titulo || "").toLowerCase();
  for (var i = 0; i < window.EBOOKS.length; i++) {
    if (titulo.indexOf(window.EBOOKS[i].titulo.toLowerCase()) >= 0) return window.EBOOKS[i];
  }
  return null;
}
function renderHero(novidade) {
  novidadeAtual = novidade;
  var eb = novidade ? (acharEbook(novidade.titulo) || window.EBOOKS[0]) : window.EBOOKS[0];
  document.getElementById("hero-eyebrow").textContent = novidade ? ("Novo · " + (novidade.mes || "Pacote do mês")) : "Destaque da biblioteca";
  document.getElementById("hero-titulo").textContent = novidade ? novidade.titulo : eb.titulo;
  document.getElementById("hero-desc").textContent = novidade ? (novidade.descricao || eb.tema) : eb.tema;
  document.getElementById("hero-fundo-img").src = window.CAPAS[eb.slug] || "";
  document.getElementById("hero-acao").innerHTML =
    "<button class='btn' onclick='abrirEbook(\"" + eb.slug + "\")'>Ver o pacote</button> " +
    "<button class='btn fantasma' onclick='ir(\"novidades\")'>Novidades do mês</button>";
  pintarHeroMarca();
}

/* ---------- Modal de detalhe do e-book ---------- */
function abrirEbook(slug) {
  var e = null;
  window.EBOOKS.forEach(function(x){ if (x.slug === slug) e = x; });
  if (!e) return;
  document.getElementById("m-capa").src = window.CAPAS[e.slug] || "";
  document.getElementById("m-titulo").textContent = e.titulo;
  document.getElementById("m-desc").textContent = e.tema;
  document.getElementById("m-marca-nome").textContent = marca();
  document.getElementById("m-acao").innerHTML = temPdf(e)
    ? "<button class='btn' onclick='baixar(\"" + e.slug + "\")'>Baixar PDF</button>"
    : "<span class='pill producao' style='font-size:.85rem;padding:7px 14px'>PDF em produção — ele aparece aqui assim que for publicado</span>";
  document.getElementById("modal-ebook").className = "modal-fundo aberto";
  document.body.style.overflow = "hidden";
}
function fecharModal() {
  document.getElementById("modal-ebook").className = "modal-fundo";
  document.body.style.overflow = "";
}
document.addEventListener("keydown", function(ev){ if (ev.key === "Escape") { fecharModal(); fecharEditor(); } });

function copiar(id, btn) {
  var t = document.getElementById(id).textContent;
  function feito() {
    if (btn) {
      var original = btn.textContent;
      btn.textContent = "Copiado! ✓"; btn.classList.add("copiado");
      setTimeout(function(){ btn.textContent = original; btn.classList.remove("copiado"); }, 1800);
    }
    msg("painel-msg", "Texto copiado! É só colar onde você vai postar/enviar. 💚", true);
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(feito, function(){ copiaManual(t); feito(); });
  } else { copiaManual(t); feito(); }
}
function copiaManual(t) {
  var ta = document.createElement("textarea");
  ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  try { document.execCommand("copy"); } catch (e) {}
  document.body.removeChild(ta);
}

async function baixar(slug) {
  var r = await sb.storage.from("ebooks").createSignedUrl(slug + ".pdf", 3600);
  if (r.error) { msg("painel-msg", "Arquivo ainda em produção. Ele aparece aqui assim que for publicado.", false); return; }
  window.open(r.data.signedUrl, "_blank");
}

async function carregarBucket() {
  var r = await sb.storage.from("ebooks").list("", { limit: 200 });
  if (!r.error && r.data) { arquivosBucket = r.data.map(function(o){ return o.name; }); renderTudo(); }
}

async function carregarNovidades() {
  var r = await sb.from("novidades").select("*").order("created_at", { ascending: false });
  var el = document.getElementById("lista-novidades");
  var row = document.getElementById("row-novidades");
  if (r.error || !r.data || !r.data.length) {
    el.innerHTML = "<div class='card'><p>Nenhuma novidade por enquanto — o próximo pacote entra no início do mês.</p></div>";
    row.innerHTML = "<div class='mini-card'><h3>Em breve</h3><p>O próximo pacote entra no início do mês.</p></div>";
    renderHero(null);
    return;
  }
  renderHero(r.data[0]);
  row.innerHTML = r.data.map(function(n){
    var eb = acharEbook(n.titulo);
    if (eb) return capaCard(eb);
    return "<div class='mini-card'><span class='pill dourada'>" + esc(n.mes) + "</span><h3>" + esc(n.titulo) + "</h3><p>" + esc(n.descricao) + "</p></div>";
  }).join("");
  el.innerHTML = r.data.map(function(n){
    return "<div class='card'><span class='pill dourada'>" + esc(n.mes) + "</span><h3 style='margin-top:10px'>" + esc(n.titulo) + "</h3><p>" + esc(n.descricao) + "</p></div>";
  }).join("");
}

function cotaMax() { return perfil.plano === "vitalicio" ? 2 : 1; }

async function carregarPedidos() {
  var r = await sb.from("pedidos").select("*").eq("user_id", usuario.id).order("created_at", { ascending: false });
  var el = document.getElementById("lista-pedidos");
  var row = document.getElementById("row-pedidos");
  var lista = (r.data || []);
  var agora = new Date();
  var doMes = lista.filter(function(p){ var d = new Date(p.created_at); return d.getMonth() === agora.getMonth() && d.getFullYear() === agora.getFullYear(); }).length;
  var restam = Math.max(0, cotaMax() - doMes);
  window.restamPedidos = restam;
  document.getElementById("cota-texto").textContent = "Você ainda tem " + restam + " pedido(s) neste mês (plano " + (perfil.plano === "vitalicio" ? "Vitalício: 2/mês" : "Mensal: 1/mês") + ").";
  // Cadeado: cota do mês esgotada → formulário vira convite (upgrade ou renovação)
  var form = document.getElementById("form-pedido");
  var lock = document.getElementById("pedido-bloqueado");
  if (restam <= 0) {
    form.style.display = "none"; lock.style.display = "block";
    lock.innerHTML = "<div class='lock'>🔒</div>" +
      (perfil.plano === "vitalicio"
        ? "<h3>Você já usou seus 2 pedidos deste mês</h3><p>Sua cota renova no dia 1º do próximo mês. Enquanto isso, sua biblioteca e os pacotes mensais continuam chegando normalmente.</p>"
        : "<h3>Sua cota deste mês acabou</h3><p>No plano Mensal você tem 1 pedido por mês. No <strong style='color:#fff'>Vitalício</strong> são 2 pedidos por mês, a biblioteca é sua para sempre e você nunca mais paga mensalidade.</p><button class='btn' onclick='ir(\"plano\")'>Quero o Vitalício — R$ 399 único</button>");
  } else {
    form.style.display = "block"; lock.style.display = "none";
  }
  var nomes = { recebido: "📥 Recebido", producao: "🛠️ Em produção", entregue: "✅ Entregue" };
  // Fileira "Seus Pedidos" na Início
  if (!lista.length) {
    row.innerHTML = "<div class='mini-card' onclick='ir(\"pedidos\")'><h3>🛠️ Nenhum pedido ainda</h3><p>Você ainda não fez pedidos — peça seu primeiro material sob encomenda, do tema que seu público mais pede.</p><span class='abrir'>Fazer meu primeiro pedido ›</span></div>";
    el.innerHTML = "<p style='color:var(--muted)'>Nenhum pedido ainda.</p>";
    return;
  }
  row.innerHTML = lista.map(function(p){
    var link = p.arquivo_url ? "<br><a href='" + esc(p.arquivo_url) + "' target='_blank' onclick='event.stopPropagation()'>Baixar material</a>" : "";
    return "<div class='mini-card pedido-card' onclick='ir(\"pedidos\")'><span class='pill'>" + esc(p.tipo) + "</span><h3>" + esc(p.tema) + "</h3>" +
      "<span class='status'>" + (nomes[p.status] || p.status) + "</span><p>" + new Date(p.created_at).toLocaleDateString("pt-BR") + link + "</p></div>";
  }).join("");
  el.innerHTML = lista.map(function(p){
    var botao = p.arquivo_url ? " · <a href='" + esc(p.arquivo_url) + "' target='_blank'>baixar material</a>" : "";
    return "<div class='pedido-item'><strong>" + esc(p.tipo) + " — " + esc(p.tema) + "</strong><br>" +
      "<small>" + (nomes[p.status] || p.status) + " · " + new Date(p.created_at).toLocaleDateString("pt-BR") + botao + "</small></div>";
  }).join("");
}

async function enviarPedido() {
  if (typeof window.restamPedidos === "number" && window.restamPedidos <= 0) {
    msg("painel-msg", "Sua cota de pedidos deste mês acabou. No Vitalício são 2 por mês — veja em Meu Plano.", false);
    return;
  }
  var tema = document.getElementById("p-tema").value.trim();
  if (!tema) { msg("painel-msg", "Me conta o tema do material que você quer encomendar.", false); return; }
  var dados = {
    user_id: usuario.id,
    tipo: document.getElementById("p-tipo").value,
    tema: tema,
    publico: document.getElementById("p-publico").value.trim(),
    detalhes: document.getElementById("p-detalhes").value.trim()
  };
  var r = await sb.from("pedidos").insert(dados);
  if (r.error) { msg("painel-msg", "Erro ao enviar o pedido: " + r.error.message, false); return; }
  document.getElementById("p-tema").value = ""; document.getElementById("p-publico").value = ""; document.getElementById("p-detalhes").value = "";
  msg("painel-msg", "Pedido recebido! Nossa equipe produz em até 5 dias úteis e ele aparece aqui como Entregue. 💚", true);
  carregarPedidos();
}

function checarGuiaDestaque() {
  var el = document.getElementById("guia-destaque");
  if (!el) return;
  var visto = false;
  try { visto = !!localStorage.getItem("maquinaGuiaVisto"); } catch (e) {}
  el.style.display = visto ? "none" : "flex";
}

function ir(secao) {
  if (secao === "guia") {
    try { localStorage.setItem("maquinaGuiaVisto", "1"); } catch (e) {}
    checarGuiaDestaque();
  }
  ["inicio","marca","ebooks","novidades","stories","posts","funil","pedidos","guia","plano","kit","cfn","cobrar","mensagens"].forEach(function(s){
    document.getElementById("secao-" + s).style.display = s === secao ? "block" : "none";
  });
  document.querySelectorAll(".barra-app nav button[data-secao]").forEach(function(b){
    b.className = b.getAttribute("data-secao") === secao ? "ativo" : "";
  });
  window.scrollTo({ top: 0 });
}

(async function(){
  var s = await sb.auth.getSession();
  if (s.data.session) iniciar(s.data.session.user);
  else document.getElementById("tela-auth").style.display = "flex";
})();

/* ============================================================
   EDITOR DE ARTES — "tipo Canva" enxuto, Canvas 2D puro.
   A cliente escolhe o modelo, edita o texto e baixa o PNG
   pronto no tamanho final (story 1080×1920 · post 1080×1350),
   já com a cor e a assinatura da marca dela.
   ============================================================ */
var editor = { tipo: "story", modelo: 1, W: 1080, H: 1920, tema: "" };
var ARTE_PRETO = { r: 10, g: 16, b: 11 }, ARTE_BRANCO = { r: 255, g: 255, b: 255 };

function limparEmoji(t) {
  return (t || "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0E}\u{FE0F}\u{20E3}\u{200D}\u{203C}\u{2049}\u{2122}\u{2139}]/gu, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
function hexRgb(hex) {
  hex = (hex || "#1E5631").replace("#", "");
  if (hex.length === 3) hex = hex.split("").map(function(c){ return c + c; }).join("");
  var n = parseInt(hex, 16);
  if (isNaN(n)) return { r: 30, g: 86, b: 49 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function rgbCss(c, a) { return "rgba(" + c.r + "," + c.g + "," + c.b + "," + (a == null ? 1 : a) + ")"; }
function misturar(c, alvo, f) {
  return { r: Math.round(c.r + (alvo.r - c.r) * f), g: Math.round(c.g + (alvo.g - c.g) * f), b: Math.round(c.b + (alvo.b - c.b) * f) };
}
function textoSobre(c) { return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255 > 0.62 ? "#14231A" : "#FFFFFF"; }
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function quebrarLinhas(ctx, texto, maxW) {
  var linhas = [];
  (texto || "").split("\n").forEach(function(par) {
    var palavras = par.split(/\s+/).filter(Boolean);
    if (!palavras.length) { linhas.push(""); return; }
    var atual = "";
    palavras.forEach(function(p) {
      var teste = atual ? atual + " " + p : p;
      if (ctx.measureText(teste).width <= maxW || !atual) atual = teste;
      else { linhas.push(atual); atual = p; }
    });
    if (atual) linhas.push(atual);
  });
  return linhas;
}
function dividirTextoArte(texto) {
  texto = (texto || "").trim();
  var m = texto.match(/^([\s\S]{8,130}?[.!?…])\s+([\s\S]{30,})$/);
  if (m) return { titulo: m[1].trim(), corpo: m[2].trim() };
  if (texto.length <= 130) return { titulo: texto, corpo: "" };
  return { titulo: "", corpo: texto };
}
function paletaArte(modelo, marcaCor) {
  if (modelo === 2) return {
    titulo: "#16241A", corpo: "#3D4F42",
    pillFundo: rgbCss(marcaCor), pillTexto: textoSobre(marcaCor),
    destaque: rgbCss(marcaCor), linha: rgbCss(marcaCor, 0.35),
    assinatura: rgbCss(misturar(marcaCor, ARTE_PRETO, 0.15))
  };
  if (modelo === 3) return {
    titulo: "#FFFFFF", corpo: "rgba(232,238,228,.92)",
    pillFundo: rgbCss(marcaCor), pillTexto: textoSobre(marcaCor),
    destaque: "#E7C65A", linha: "rgba(255,255,255,.25)", assinatura: "#FFFFFF"
  };
  return {
    titulo: "#FFFFFF", corpo: "rgba(255,255,255,.93)",
    pillFundo: "rgba(255,255,255,.16)", pillTexto: "#FFFFFF",
    destaque: "#E7C65A", linha: "rgba(255,255,255,.4)", assinatura: "#FFFFFF"
  };
}
function desenharFundoArte(ctx, W, H, modelo, marcaCor) {
  if (modelo === 2) {
    ctx.fillStyle = "#F7F3EC"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = rgbCss(marcaCor, 0.10);
    ctx.beginPath(); ctx.arc(W - 90, 130, 300, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(30, H - 330, 240, 0, 7); ctx.fill();
    return;
  }
  var g = ctx.createLinearGradient(0, 0, 0, H);
  if (modelo === 1) {
    g.addColorStop(0, rgbCss(misturar(marcaCor, ARTE_BRANCO, 0.10)));
    g.addColorStop(1, rgbCss(misturar(marcaCor, ARTE_PRETO, 0.32)));
  } else {
    g.addColorStop(0, rgbCss(misturar(marcaCor, ARTE_PRETO, 0.45)));
    g.addColorStop(0.55, "#0B120C");
    g.addColorStop(1, "#070B08");
  }
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  var rg = ctx.createRadialGradient(W * 0.85, H * 0.08, 40, W * 0.85, H * 0.08, W * 0.75);
  rg.addColorStop(0, rgbCss(marcaCor, 0.32));
  rg.addColorStop(1, rgbCss(marcaCor, 0));
  ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
  if (modelo === 3) { ctx.fillStyle = rgbCss(marcaCor); ctx.fillRect(0, 0, W, 16); }
}
function desenharRodapeArte(ctx, W, H, modelo, marcaCor, pal, assinatura) {
  if (!assinatura) return;
  var textoAss = /^por\s/i.test(assinatura) ? assinatura : "por " + assinatura;
  var mx = 96, maxW = W - mx * 2, tam = 50;
  ctx.textBaseline = "top";
  ctx.font = "700 " + tam + "px Arial, Helvetica, sans-serif";
  while (ctx.measureText(textoAss).width > maxW && tam > 28) { tam -= 3; ctx.font = "700 " + tam + "px Arial, Helvetica, sans-serif"; }
  if (modelo === 3) {
    ctx.fillStyle = rgbCss(marcaCor);
    ctx.fillRect(0, H - 176, W, 176);
    ctx.fillStyle = textoSobre(marcaCor);
    ctx.fillText(textoAss, mx, H - 176 + 62);
  } else {
    ctx.fillStyle = pal.linha;
    ctx.fillRect(mx, H - 196, maxW, 2);
    ctx.fillStyle = pal.assinatura;
    ctx.fillText(textoAss, mx, H - 158);
  }
}
function desenharArte() {
  var cv = document.getElementById("arte-canvas");
  if (!cv) return;
  var ctx = cv.getContext("2d");
  var W = editor.W, H = editor.H;
  var marcaCor = hexRgb((perfil && perfil.cor) || "#1E5631");
  var pal = paletaArte(editor.modelo, marcaCor);
  desenharFundoArte(ctx, W, H, editor.modelo, marcaCor);
  var mx = 96, maxW = W - mx * 2;
  var y = editor.tipo === "story" ? 120 : 100;
  if (editor.tema) {
    ctx.font = "700 34px Arial, Helvetica, sans-serif";
    var tw = ctx.measureText(editor.tema.toUpperCase()).width;
    var pw = Math.min(tw + 56, maxW), ph = 66;
    if (pal.pillFundo) { ctx.fillStyle = pal.pillFundo; rr(ctx, mx, y, pw, ph, 33); ctx.fill(); }
    ctx.fillStyle = pal.pillTexto;
    ctx.textBaseline = "middle";
    ctx.fillText(editor.tema.toUpperCase(), mx + 28, y + ph / 2 + 2, maxW - 56);
    y += ph + 64;
  } else { y += 26; }
  ctx.fillStyle = pal.destaque;
  rr(ctx, mx, y, 96, 12, 6); ctx.fill();
  y += 62;
  var partes = dividirTextoArte(document.getElementById("editor-texto").value);
  var dispH = H - 215 - y;
  var tamT = editor.tipo === "story" ? 96 : 104, tamC = 57;
  var linhasT = [], linhasC = [], altT = 0, altC = 0, total = 0;
  while (true) {
    ctx.font = "900 " + tamT + "px 'Arial Black', Arial, Helvetica, sans-serif";
    linhasT = partes.titulo ? quebrarLinhas(ctx, partes.titulo, maxW) : [];
    altT = linhasT.length * tamT * 1.16;
    ctx.font = "400 " + tamC + "px Arial, Helvetica, sans-serif";
    linhasC = partes.corpo ? quebrarLinhas(ctx, partes.corpo, maxW) : [];
    altC = linhasC.length * tamC * 1.34;
    total = altT + (linhasT.length && linhasC.length ? 42 : 0) + altC;
    if (total <= dispH || (tamT <= 46 && tamC <= 34)) break;
    tamT = Math.max(46, tamT - 5);
    tamC = Math.max(34, tamC - 3);
  }
  ctx.textBaseline = "top";
  ctx.fillStyle = pal.titulo;
  ctx.font = "900 " + tamT + "px 'Arial Black', Arial, Helvetica, sans-serif";
  linhasT.forEach(function(l) { ctx.fillText(l, mx, y); y += tamT * 1.16; });
  if (linhasT.length && linhasC.length) y += 42;
  ctx.fillStyle = pal.corpo;
  ctx.font = "400 " + tamC + "px Arial, Helvetica, sans-serif";
  linhasC.forEach(function(l) { ctx.fillText(l, mx, y); y += tamC * 1.34; });
  desenharRodapeArte(ctx, W, H, editor.modelo, marcaCor, pal, document.getElementById("editor-assinatura").value.trim());
}
function abrirEditor(tipo, i) {
  var textoArte;
  if (tipo === "story") {
    var s = window.STORIES[i];
    editor.tema = s.tema || "";
    textoArte = limparEmoji(comNome(s.texto));
    editor.W = 1080; editor.H = 1920;
  } else {
    var p = window.POSTS[i];
    editor.tema = "";
    textoArte = limparEmoji(comNome(p.titulo));
    editor.W = 1080; editor.H = 1350;
  }
  editor.tipo = tipo; editor.modelo = 1;
  var cv = document.getElementById("arte-canvas");
  cv.width = editor.W; cv.height = editor.H;
  document.getElementById("editor-texto").value = textoArte;
  document.getElementById("editor-assinatura").value = marca();
  document.getElementById("editor-titulo").textContent = tipo === "story" ? "🎨 Arte do story" : "🎨 Arte do post";
  document.getElementById("editor-baixar").textContent = "⬇ Baixar PNG (" + editor.W + "×" + editor.H + ")";
  document.querySelectorAll("#editor-modelos .modelo-btn").forEach(function(b) {
    b.classList.toggle("ativo", b.getAttribute("data-modelo") === "1");
  });
  document.getElementById("modal-editor").className = "modal-fundo aberto";
  document.body.style.overflow = "hidden";
  desenharArte();
}
function fecharEditor() {
  var m = document.getElementById("modal-editor");
  if (m) m.className = "modal-fundo";
  if (document.getElementById("modal-ebook").className.indexOf("aberto") < 0) document.body.style.overflow = "";
}
function trocarModelo(n) {
  editor.modelo = n;
  document.querySelectorAll("#editor-modelos .modelo-btn").forEach(function(b) {
    b.classList.toggle("ativo", b.getAttribute("data-modelo") === String(n));
  });
  desenharArte();
}
function baixarArte() {
  var cv = document.getElementById("arte-canvas");
  var nome = "arte-" + editor.tipo + "-" + editor.W + "x" + editor.H + ".png";
  function salvar(url) {
    var a = document.createElement("a");
    a.href = url; a.download = nome;
    document.body.appendChild(a); a.click();
    setTimeout(function() { document.body.removeChild(a); if (url.indexOf("blob:") === 0) URL.revokeObjectURL(url); }, 500);
  }
  if (cv.toBlob) {
    cv.toBlob(function(b) { if (b) salvar(URL.createObjectURL(b)); else salvar(cv.toDataURL("image/png")); }, "image/png");
  } else {
    salvar(cv.toDataURL("image/png"));
  }
  msg("painel-msg", "Arte baixada no tamanho certo — é só postar! 🎨", true);
}
