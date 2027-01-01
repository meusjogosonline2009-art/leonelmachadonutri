// Máquina de E-books do Nutri — área de membros (Supabase Auth + dados)
var SUPA_URL = "https://bapvarlidnvqoaulwdok.supabase.co";
var SUPA_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJhcHZhcmxpZG52cW9hdWx3ZG9rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg3NjQyOTEsImV4cCI6MjExNDM0MDI5MX0.9aRMwIvlj2iROeQ8qV7-6DVvoOyRQLhdq6ys2fQhK2s";
var sb = window.supabase.createClient(SUPA_URL, SUPA_ANON);
var usuario = null, perfil = null, arquivosBucket = [];

function msg(id, texto, ok) {
  var el = document.getElementById(id);
  el.textContent = texto; el.className = "msg " + (ok ? "ok" : "erro");
  if (texto) setTimeout(function(){ el.className = "msg"; el.textContent = ""; }, 6000);
}
function marca() { return (perfil && perfil.nome_marca) ? perfil.nome_marca : "sua marca"; }
function comNome(t) { return (t || "").split("{nome}").join(marca()); }
function esc(s) { return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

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
  document.getElementById("tela-painel").style.display = "flex";
  aplicarPerfil();
  renderTudo();
  carregarBucket(); carregarNovidades(); carregarPedidos();
}

function aplicarPerfil() {
  document.getElementById("menu-marca").textContent = marca();
  document.getElementById("menu-plano").textContent = perfil.plano === "vitalicio" ? "Plano Vitalício" : "Plano Mensal";
  if (perfil.cor) document.documentElement.style.setProperty("--marca", perfil.cor);
  document.querySelector(".menu").style.background = perfil.cor || "#123B24";
  document.getElementById("f-marca").value = perfil.nome_marca || "";
  document.getElementById("f-nome").value = perfil.nome || "";
  document.getElementById("f-cor").value = perfil.cor || "#1E5631";
  document.getElementById("f-cidade").value = perfil.cidade || "";
  document.getElementById("f-whats").value = perfil.whatsapp || "";
  document.getElementById("f-insta").value = perfil.instagram || "";
  document.getElementById("card-plano").innerHTML =
    "<h3>" + (perfil.plano === "vitalicio" ? "⭐ Plano Vitalício — R$ 399 único" : "Plano Mensal — R$ 99/mês") + "</h3>" +
    "<p>Conta: <strong>" + esc(perfil.email || usuario.email) + "</strong><br>Marca: <strong>" + esc(marca()) + "</strong></p>" +
    "<p style='margin-top:8px;font-size:.92rem;color:#4c5847'>" +
    (perfil.plano === "vitalicio"
      ? "Você tem acesso para sempre à biblioteca, a todos os pacotes futuros e a 2 pedidos sob encomenda por mês."
      : "Sua assinatura dá acesso à biblioteca, ao pacote novo de cada mês e a 1 pedido sob encomenda por mês.") + "</p>";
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

function capaHTML(e, extra) {
  return "<div class='capa-card'><img alt='Capa " + esc(e.titulo) + "' src='" + (window.CAPAS[e.slug] || "") + "'>" +
    "<h3>" + esc(e.titulo) + "</h3><p>" + esc(e.tema) + "</p>" + (extra || "") + "</div>";
}

function renderTudo() {
  // Prévia de capas com a marca
  document.getElementById("previa-capas").innerHTML = window.EBOOKS.slice(0, 4).map(function(e){
    return "<div class='capa-card'><img alt='' src='" + (window.CAPAS[e.slug] || "") + "'><h3>" + esc(e.titulo) + "</h3><p>por " + esc(marca()) + "</p></div>";
  }).join("");
  // Biblioteca
  document.getElementById("lista-ebooks").innerHTML = window.EBOOKS.map(function(e){
    var tem = arquivosBucket.indexOf(e.slug + ".pdf") >= 0;
    var botao = tem
      ? "<p style='padding-bottom:12px'><button class='btn verde' style='padding:9px 18px;font-size:.85rem' onclick='baixar(\"" + e.slug + "\")'>Baixar PDF</button></p>"
      : "<p style='padding-bottom:12px'><span class='pill producao'>PDF em produção</span></p>";
    return capaHTML(e, botao);
  }).join("");
  // Stories
  document.getElementById("lista-stories").innerHTML = window.STORIES.map(function(s, i){
    return "<div class='card'><span class='pill'>" + esc(s.tema) + "</span><div class='texto-copia' id='story-" + i + "'>" + esc(s.texto) + "</div>" +
      "<button class='btn verde' style='padding:8px 18px;font-size:.85rem' onclick='copiar(\"story-" + i + "\")'>Copiar texto</button></div>";
  }).join("");
  // Posts
  document.getElementById("lista-posts").innerHTML = window.POSTS.map(function(p, i){
    return "<div class='card'><h3>" + esc(p.titulo) + "</h3><div class='texto-copia' id='post-" + i + "'>" + esc(comNome(p.legenda)) + "</div>" +
      "<button class='btn verde' style='padding:8px 18px;font-size:.85rem' onclick='copiar(\"post-" + i + "\")'>Copiar legenda</button></div>";
  }).join("");
  // Funil
  document.getElementById("lista-funil").innerHTML = window.FUNIL.map(function(f, i){
    return "<div class='card'><span class='pill'>" + esc(f.etapa) + "</span><div class='texto-copia' id='funil-" + i + "'>" + esc(comNome(f.texto)) + "</div>" +
      "<button class='btn verde' style='padding:8px 18px;font-size:.85rem' onclick='copiar(\"funil-" + i + "\")'>Copiar mensagem</button></div>";
  }).join("");
}

function copiar(id) {
  var t = document.getElementById(id).textContent;
  if (navigator.clipboard) navigator.clipboard.writeText(t);
  msg("painel-msg", "Texto copiado! É só colar onde você vai postar/enviar. 💚", true);
  window.scrollTo({ top: 0, behavior: "smooth" });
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
  if (r.error || !r.data || !r.data.length) { el.innerHTML = "<div class='card'><p>Nenhuma novidade por enquanto — o próximo pacote entra no início do mês.</p></div>"; return; }
  el.innerHTML = r.data.map(function(n){
    return "<div class='card'><span class='pill'>" + esc(n.mes) + "</span><h3>" + esc(n.titulo) + "</h3><p>" + esc(n.descricao) + "</p></div>";
  }).join("");
}

function cotaMax() { return perfil.plano === "vitalicio" ? 2 : 1; }

async function carregarPedidos() {
  var r = await sb.from("pedidos").select("*").eq("user_id", usuario.id).order("created_at", { ascending: false });
  var el = document.getElementById("lista-pedidos");
  var lista = (r.data || []);
  var agora = new Date();
  var doMes = lista.filter(function(p){ var d = new Date(p.created_at); return d.getMonth() === agora.getMonth() && d.getFullYear() === agora.getFullYear(); }).length;
  var restam = Math.max(0, cotaMax() - doMes);
  document.getElementById("cota-texto").textContent = "Você ainda tem " + restam + " pedido(s) neste mês (plano " + (perfil.plano === "vitalicio" ? "Vitalício: 2/mês" : "Mensal: 1/mês") + ").";
  if (!lista.length) { el.innerHTML = "<p style='color:#66705f'>Nenhum pedido ainda.</p>"; return; }
  var nomes = { recebido: "📥 Recebido", producao: "🛠️ Em produção", entregue: "✅ Entregue" };
  el.innerHTML = lista.map(function(p){
    var botao = p.arquivo_url ? " · <a href='" + esc(p.arquivo_url) + "' target='_blank'>baixar material</a>" : "";
    return "<p style='padding:8px 0;border-bottom:1px solid #eee'><strong>" + esc(p.tipo) + " — " + esc(p.tema) + "</strong><br>" +
      "<small>" + (nomes[p.status] || p.status) + " · " + new Date(p.created_at).toLocaleDateString("pt-BR") + botao + "</small></p>";
  }).join("");
}

async function enviarPedido() {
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

function ir(secao) {
  ["marca","ebooks","novidades","stories","posts","funil","pedidos","guia","plano"].forEach(function(s){
    document.getElementById("secao-" + s).style.display = s === secao ? "block" : "none";
  });
  document.querySelectorAll(".menu button[data-secao]").forEach(function(b){
    b.className = b.getAttribute("data-secao") === secao ? "ativo" : "";
  });
  window.scrollTo({ top: 0 });
}

(async function(){
  var s = await sb.auth.getSession();
  if (s.data.session) iniciar(s.data.session.user);
  else document.getElementById("tela-auth").style.display = "block";
})();
