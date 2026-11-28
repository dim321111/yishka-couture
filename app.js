const contenu = document.getElementById("contenu");
const MESURES_FEMME = [
  "Tour de cou","Carrure","Tour de poitrine","Écart des seins","Hauteur de poitrine",
  "Longueur buste","Tour de taille","Tour de hanches","Longueur jupe/robe",
  "Longueur pantalon","Entrejambe","Tour de cuisse","Longueur de manche",
  "Tour de bras","Tour de poignet"
];
const MESURES_HOMME = [
  "Tour de cou","Épaule","Carrure dos","Tour de poitrine","Tour de taille",
  "Tour de hanches","Longueur chemise","Longueur pantalon","Entrejambe",
  "Tour de cuisse","Tour de genou","Longueur manche","Tour de bras",
  "Tour de poignet"
];
const MESURES = MESURES_FEMME;
const STATUTS = ["En attente","En couture","Prêt","Livré"];

function charger(key) {
  try { return JSON.parse(localStorage.getItem(key) || "[]"); }
  catch (_) { return []; }
}
function sauver(key, valeur) {
  localStorage.setItem(key, JSON.stringify(valeur));
  creerSauvegardeAutomatique();
}
function chargerClients() { return charger("clients"); }
function sauverClients(v) { sauver("clients", v); }
function chargerCommandes() { return charger("commandes"); }
function sauverCommandes(v) { sauver("commandes", v); }
function aujourdhui() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function echapper(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[c]));
}
function redimensionnerPhoto(fichier) {
  return new Promise((resolve,reject)=>{
    const lecteur=new FileReader();
    lecteur.onerror=()=>reject(new Error("Lecture de la photo impossible"));
    lecteur.onload=()=>{
      const image=new Image();
      image.onerror=()=>reject(new Error("Format de photo invalide"));
      image.onload=()=>{
        const ratio=Math.min(1,800/Math.max(image.naturalWidth,image.naturalHeight));
        const canvas=document.createElement("canvas");
        canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
        canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
        const contexte=canvas.getContext("2d");
        contexte.fillStyle="#ffffff";
        contexte.fillRect(0,0,canvas.width,canvas.height);
        contexte.drawImage(image,0,0,canvas.width,canvas.height);

        let resultat="";
        for (const qualite of [0.7,0.55,0.4,0.25]) {
          resultat=canvas.toDataURL("image/jpeg",qualite);
          const taille=(resultat.length*3)/4;
          if (taille < 700*1024) break;
        }
        const taille=(resultat.length*3)/4;
        if (taille >= 700*1024) {
          reject(new Error("La photo reste supérieure à 700 Ko après réduction"));
          return;
        }
        resolve(resultat);
      };
      image.src=lecteur.result;
    };
    lecteur.readAsDataURL(fichier);
  });
}
function identifiant() { return Date.now() + Math.floor(Math.random()*1000); }
function totalPaye(c) { return (c.paiements || []).reduce((s,p) => s + Number(p.montant || 0),0); }
function money(n) { return new Intl.NumberFormat("fr-CD",{maximumFractionDigits:0}).format(Number(n)||0); }
function montantDouble(n, tauxFixe) {
  const franc = Number(n)||0;
  const taux = Number(tauxFixe) > 0 ? Number(tauxFixe) : chargerTaux().valeur;
  return `${money(franc)} FC · ${money(franc/taux)} $`;
}
function dateFr(str) {
  if (!str) return "?";
  const [y,m,d] = str.split("-");
  return d && m && y ? `${d}/${m}/${y}` : str;
}
function joursJusquaLivraison(str) {
  if (!str) return null;
  const aujourd = new Date();
  aujourd.setHours(0,0,0,0);
  const [y,m,j] = str.split("-").map(Number);
  const livraison = new Date(y,m-1,j);
  livraison.setHours(0,0,0,0);
  return Math.round((livraison-aujourd)/86400000);
}
function texteLivraison(str) {
  const jours = joursJusquaLivraison(str);
  if (jours === null) return "Date de livraison inconnue";
  if (jours < 0) {
    const ecart = Math.abs(jours);
    return `En retard de ${ecart} jour${ecart>1?"s":""}`;
  }
  if (jours === 0) return "À livrer aujourd’hui";
  return `Dans ${jours} jour${jours>1?"s":""}`;
}

function chargerTaux() {
  const stored = localStorage.getItem("tauxChange");
  const manuel = localStorage.getItem("tauxChangeManuel") === "true";
  return {
    valeur: stored ? Number(stored) : 2800,
    manuel
  };
}
function sauvegarderTaux(valeur, manuel) {
  localStorage.setItem("tauxChange", String(valeur));
  localStorage.setItem("tauxChangeManuel", manuel ? "true" : "false");
  creerSauvegardeAutomatique();
  window.dispatchEvent(new CustomEvent("yishka-reglages-change"));
}
function creerSauvegardeAutomatique() {
  try {
    const snapshot = {
      sauvegardeLe: new Date().toISOString(),
      clients: chargerClients(),
      commandes: chargerCommandes(),
      tauxChange: chargerTaux()
    };
    localStorage.setItem("yishkaSauvegardeAutomatique", JSON.stringify(snapshot));
  } catch (_) {}
}
function lireSauvegardeAutomatique() {
  try {
    return JSON.parse(localStorage.getItem("yishkaSauvegardeAutomatique") || "null");
  } catch (_) {
    return null;
  }
}
async function obtenirTauxActuel() {
  const response = await fetch("https://open.er-api.com/v6/latest/USD", {cache:"no-store"});
  if (!response.ok) throw new Error("Taux indisponible");
  const data = await response.json();
  const taux = Number(data.rates && data.rates.CDF);
  if (!taux) throw new Error("CDF indisponible");
  return taux;
}
async function mettreAJourTauxDefaut() {
  try {
    const taux = await obtenirTauxActuel();
    const config = chargerTaux();
    if (!config.manuel) {
      sauvegarderTaux(taux, false);
      const tauxInput = document.getElementById("taux-change");
      const source = document.getElementById("source-taux");
      if (tauxInput) tauxInput.value = taux;
      if (source) source.textContent = "Taux actuel par défaut";
    }
  } catch (_) {
    // La dernière valeur enregistrée reste disponible hors ligne.
  }
}

function activerOnglet(id) {
  document.querySelectorAll(".tab").forEach(el => el.classList.remove("active"));
  document.getElementById(id).classList.add("active");
}
function rappelExportHtml() {
  const derniere = localStorage.getItem("yishkaDerniereSauvegarde");
  if (!derniere) {
    return `<div class="panel soon-card"><b>Aucune sauvegarde récente</b><br><span class="muted">Exportez les données pour protéger les modifications.</span><br><button id="export-rappel" class="secondary small" type="button">Exporter maintenant</button></div>`;
  }
  const deltaMs = Date.now() - new Date(derniere).getTime();
  const jours = Number.isFinite(deltaMs) ? Math.floor(deltaMs / 86400000) : 0;
  const texte = jours === 0 ? "Dernière sauvegarde aujourd'hui" :
    `Dernière sauvegarde il y a ${jours} jour${jours>1?"s":""}`;
  return `<div class="panel ${jours>=7?"danger-card":"soon-card"}">
    <b>${texte}</b>
    ${jours>=7?`<div class="rouge">Une nouvelle sauvegarde est recommandée.</div><button id="export-rappel" class="secondary small" type="button">Exporter maintenant</button>`:""}
  </div>`;
}
function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("show");
  window.clearTimeout(window.toastTimer);
  window.toastTimer = window.setTimeout(() => el.classList.remove("show"), 2600);
}

function afficherTableau() {
  activerOnglet("btn-tableau");
  const commandes = chargerCommandes();
  const clients = chargerClients();
  const aujourd = aujourdhui();
  const dans7 = new Date();
  dans7.setDate(dans7.getDate()+7);
  const limite = `${dans7.getFullYear()}-${String(dans7.getMonth()+1).padStart(2,"0")}-${String(dans7.getDate()).padStart(2,"0")}`;
  const rappels = commandes
    .filter(c => c.dateLivraison && c.statut !== "Livré")
    .sort((a,b) => a.dateLivraison.localeCompare(b.dateLivraison));
  const enRetard = rappels.filter(c => c.dateLivraison < aujourd);
  const prochains = rappels.filter(c => c.dateLivraison >= aujourd && c.dateLivraison <= limite);
  let encaisse = 0, reste = 0;
  commandes.forEach(c => {
    const moisPaiements = (c.paiements || [])
      .filter(p => p.date && p.date.startsWith(aujourd.slice(0,7)));
    encaisse += moisPaiements.reduce((s,p) => s + Number(p.montant || 0),0);
    reste += Math.max(0, Number(c.prix||0)-totalPaye(c));
  });

  let html = `<div class="metrics">
    <div class="metric"><span>Clients</span><strong>${clients.length}</strong></div>
    <div class="metric"><span>Commandes actives</span><strong>${commandes.filter(c=>c.statut!=="Livré").length}</strong></div>
    <div class="metric"><span>Encaissé ce mois</span><strong>${money(encaisse)} FC</strong></div>
    <div class="metric"><span>Reste à percevoir</span><strong>${money(reste)} FC</strong></div>
  </div>
  ${rappelExportHtml()}
  <div class="section-head"><h2>Livraisons à surveiller</h2></div>
  <div class="grid">`;

  if (!enRetard.length && !prochains.length) {
    html += `<div class="panel"><p class="muted">Aucune livraison prochaine ni en retard.</p></div>`;
  }
  enRetard.forEach(c => html += carteRappel(c, "Retard - "+dateFr(c.dateLivraison), "danger-card"));
  prochains.forEach(c => html += carteRappel(c, "À rendre le "+dateFr(c.dateLivraison), "soon-card"));
  html += `</div>`;

  const livrees = commandes
    .filter(c => c.statut === "Livré")
    .sort((a,b) => (b.dateLivraison||"").localeCompare(a.dateLivraison||""));
  html += `<div class="section-head" style="margin-top:20px"><h2>Historique des commandes livrées (${livrees.length})</h2></div>
  <div class="grid">`;
  if (!livrees.length) {
    html += `<div class="panel muted">Aucune commande livrée pour le moment.</div>`;
  } else {
    livrees.forEach(c => html += carteCommande(c));
  }
  html += `</div>
  <div class="card-actions" style="margin-top:16px">
    <button id="btn-export" class="secondary" type="button">Exporter les données</button>
    <button id="btn-import" class="secondary" type="button">Importer une sauvegarde</button>
    <button id="btn-restaurer-auto" class="secondary" type="button">Restaurer la sauvegarde automatique</button>
  </div>`;
  contenu.innerHTML = html;
  document.getElementById("btn-export").addEventListener("click", exporterDonnees);
  document.getElementById("btn-import").addEventListener("click", () => document.getElementById("import-fichier").click());
  document.getElementById("btn-restaurer-auto").addEventListener("click", restaurerSauvegardeAutomatique);
  const exportRappel = document.getElementById("export-rappel");
  if (exportRappel) exportRappel.addEventListener("click", exporterDonnees);
}
function carteRappel(c, texte, classe) {
  const cliente = chargerClients().find(cl => cl.id === c.clienteId);
  return `<div class="card ${classe}">
    <span class="status ${classe==="danger-card"?"late":""}">${echapper(texte)}</span>
    <h3 style="margin-bottom:4px">${echapper(cliente?.nom || "Client inconnu")}</h3>
    <div>${echapper(c.habit || "Habit")}</div>
    <div><b>${echapper(texteLivraison(c.dateLivraison))}</b> · ${dateFr(c.dateLivraison)}</div>
    <button class="text small" type="button" onclick="afficherFormCommande(${c.id})">Modifier la commande</button>
  </div>`;
}

function afficherClients() {
  activerOnglet("btn-clients");
  const clients = chargerClients();
  let html = `<div class="grid">
    <section class="panel">
      <h2>Nouveau client</h2>
      ${formulaireClient()}
    </section>
    <section>
      <div class="section-head"><h2>Clients (<span id="nombre-clientes">${clients.length}</span>)</h2></div>
      <div class="gender-filters" aria-label="Filtrer par genre">
        <button type="button" class="filter-gender active" data-gender="Tous">Tous</button>
        <button type="button" class="filter-gender" data-gender="Femme">Femmes</button>
        <button type="button" class="filter-gender" data-gender="Homme">Hommes</button>
      </div>
      <label>Rechercher un client
        <input id="recherche-cliente" type="search" placeholder="Nom ou téléphone">
      </label>
      <div class="grid">`;
  if (!clients.length) html += `<div class="panel muted">Ajoutez votre premier client.</div>`;
  clients.forEach(c => {
    const nb = chargerCommandes().filter(o => o.clienteId === c.id).length;
    const genre = c.genre || "Femme";
    html += `<div class="card clickable carte-cliente" data-genre="${genre}" data-recherche="${echapper((c.nom+" "+(c.telephone||"")).toLowerCase())}" onclick="afficherFicheCliente(${c.id})">
      <h3>${echapper(c.nom)}</h3>
      <div class="muted">${echapper(c.telephone || "Sans téléphone")}</div>
      <span class="gender-badge">${genre==="Homme"?"Homme":"Femme"}</span>
      <div>${nb} commande${nb>1?"s":""}</div>
    </div>`;
  });
  html += `</div></section></div>`;
  contenu.innerHTML = html;
  const formClient = document.getElementById("form-client");
  activerChoixGenre(formClient);
  formClient.addEventListener("submit", enregistrerClient);
  const recherche = document.getElementById("recherche-cliente");
  let genreActif = "Tous";
  function filtrerClients() {
    const terme = recherche.value.trim().toLowerCase();
    let visibles = 0;
    document.querySelectorAll(".carte-cliente").forEach(carte => {
      const visibleGenre = genreActif === "Tous" || carte.dataset.genre === genreActif;
      const visible = visibleGenre && (!terme || carte.dataset.recherche.includes(terme));
      carte.classList.toggle("hidden", !visible);
      if (visible) visibles++;
    });
    document.getElementById("nombre-clientes").textContent = visibles;
  }
  recherche.addEventListener("input", filtrerClients);
  document.querySelectorAll(".filter-gender").forEach(bouton => {
    bouton.addEventListener("click", () => {
      document.querySelectorAll(".filter-gender").forEach(el => el.classList.remove("active"));
      bouton.classList.add("active");
      genreActif = bouton.dataset.gender;
      filtrerClients();
    });
  });
}
function formulaireClient(c) {
  c = c || {nom:"",telephone:"",genre:"Femme",notes:"",mesures:{}};
  let html = `<form id="form-client" data-id="${c.id||""}">
    <div class="form-grid">
      <label>Nom complet<input name="nom" required value="${echapper(c.nom)}"></label>
      <label>Téléphone<input name="telephone" type="tel" value="${echapper(c.telephone)}"></label>
    </div>
    <fieldset class="genre-choice">
      <legend>Type de client</legend>
      <label><input type="radio" name="genre" value="Femme" ${c.genre!=="Homme"?"checked":""}> Femme</label>
      <label><input type="radio" name="genre" value="Homme" ${c.genre==="Homme"?"checked":""}> Homme</label>
    </fieldset>
    <h3>Mesures (cm)</h3><div class="grille-mesures" id="mesures-client">`;
  const mesuresInitiales = c.genre==="Homme" ? MESURES_HOMME : MESURES_FEMME;
  mesuresInitiales.forEach((m,i) => {
    html += `<label>${echapper(m)}<input name="m${i}" type="number" step="0.1" value="${echapper(c.mesures?.[m]||"")}"></label>`;
  });
  html += `</div><label>Notes<textarea name="notes">${echapper(c.notes)}</textarea></label>
    <button type="submit">${c.id?"Modifier le client":"Enregistrer le client"}</button>
  </form>`;
  return html;
}
function activerChoixGenre(form) {
  if (!form) return;
  const mesuresZone = form.querySelector("#mesures-client");
  form.querySelectorAll('input[name="genre"]').forEach(radio => {
    radio.addEventListener("change", () => {
      const mesures = radio.value === "Homme" ? MESURES_HOMME : MESURES_FEMME;
      mesuresZone.innerHTML = mesures.map((m,i) =>
        `<label>${echapper(m)}<input name="m${i}" type="number" step="0.1"></label>`
      ).join("");
    });
  });
}
function enregistrerClient(e) {
  e.preventDefault();
  const f = e.target;
  const clients = chargerClients();
  const id = f.dataset.id ? Number(f.dataset.id) : identifiant();
  const genre = f.genre.value;
  const mesuresActuelles = genre === "Homme" ? MESURES_HOMME : MESURES_FEMME;
  const mesures = {};
  mesuresActuelles.forEach((m,i) => { if (f["m"+i]?.value) mesures[m] = f["m"+i].value; });
  const data = {id, nom:f.nom.value.trim(), telephone:f.telephone.value.trim(), genre, mesures, notes:f.notes.value.trim()};
  const index = clients.findIndex(c => c.id === id);
  if (index >= 0) clients[index] = data; else clients.push(data);
  sauverClients(clients);
  window.dispatchEvent(new CustomEvent("yishka-client-upsert",{detail:data}));
  toast(index >= 0?"Client modifié":"Client enregistré");
  afficherFicheCliente(id);
}

function afficherFicheCliente(id) {
  activerOnglet("btn-clients");
  const c = chargerClients().find(cl => cl.id === id);
  if (!c) return afficherClients();
  const commandes = chargerCommandes().filter(o => o.clienteId === id);
  let html = `<button class="back secondary" type="button" onclick="afficherClients()">← Retour aux clients</button>
  <div class="detail-head">
    <div><p class="eyebrow">Fiche client</p><h2>${echapper(c.nom)}</h2><p class="muted">${echapper(c.telephone||"Sans téléphone")} · ${c.genre==="Homme"?"Homme":"Femme"}</p></div>
    <div class="card-actions">
      <button class="secondary" type="button" onclick="modifierClient(${id})">Modifier</button>
      <button class="danger" type="button" onclick="supprimerClient(${id})">Supprimer</button>
    </div>
  </div>
  <div class="grid" style="margin-top:12px">
    <section class="panel"><h3>Mesures</h3>`;
  const entries = Object.entries(c.mesures || {});
  html += entries.length ? `<table>${entries.map(([m,v])=>`<tr><td>${echapper(m)}</td><td><b>${echapper(v)} cm</b></td></tr>`).join("")}</table>` : `<p class="muted">Aucune mesure enregistrée.</p>`;
  html += `</section><section class="panel"><h3>Notes</h3><p>${echapper(c.notes||"Aucune note")}</p></section></div>
  <div class="section-head" style="margin-top:18px"><h2>Commandes (${commandes.length})</h2></div>
  <div class="grid">${commandes.length ? commandes.map(carteCommande).join("") : `<div class="panel muted">Aucune commande pour ce client.</div>`}</div>`;
  contenu.innerHTML = html;
}
function modifierClient(id) {
  const c = chargerClients().find(cl => cl.id === id);
  contenu.innerHTML = `<button class="back secondary" type="button" onclick="afficherFicheCliente(${id})">← Retour</button><div class="panel">${formulaireClient(c)}</div>`;
  const formClient = document.getElementById("form-client");
  activerChoixGenre(formClient);
  formClient.addEventListener("submit", enregistrerClient);
}
function supprimerClient(id) {
  if (!confirm("Supprimer ce client et toutes ses commandes ?")) return;
  const commandesClient = chargerCommandes().filter(c=>c.clienteId===id);
  sauverClients(chargerClients().filter(c => c.id !== id));
  sauverCommandes(chargerCommandes().filter(c => c.clienteId !== id));
  window.dispatchEvent(new CustomEvent("yishka-client-delete",{detail:id}));
  commandesClient.forEach(commande=>{
    window.dispatchEvent(new CustomEvent("yishka-commandes-delete",{detail:commande.id}));
  });
  toast("Client supprimé");
  afficherClients();
}

function afficherCommandes() {
  activerOnglet("btn-commandes");
  const clients = chargerClients();
  if (!clients.length) {
    contenu.innerHTML = `<div class="panel"><p>Ajoutez d'abord un client avant de créer une commande.</p><button type="button" onclick="afficherClients()">Ajouter un client</button></div>`;
    return;
  }
  const commandes = chargerCommandes();
  let html = `<div class="grid"><section class="panel"><h2>Nouvelle commande</h2>${formulaireCommande()}</section>
  <section>
    <div class="section-head"><h2>Commandes (<span id="nombre-commandes">${commandes.length}</span>)</h2></div>
    <div class="form-grid">
      <label>Rechercher
        <input id="recherche-commandes" type="search" placeholder="Client, habit, tissu ou date">
      </label>
      <label>Afficher
        <select id="filtre-commandes">
          <option value="Toutes">Toutes les commandes</option>
          ${STATUTS.map(s=>`<option value="${s}">${s}</option>`).join("")}
          <option value="En retard">En retard</option>
        </select>
      </label>
    </div>
    <div class="grid" id="liste-commandes">${commandes.map(carteCommande).join("")||`<div class="panel muted">Aucune commande.</div>`}</div>
  </section></div>`;
  contenu.innerHTML = html;
  activerFormCommande();
  const filtreCommandes = document.getElementById("filtre-commandes");
  const rechercheCommandes = document.getElementById("recherche-commandes");
  function filtrerCommandes() {
    const filtre = filtreCommandes.value;
    const terme = rechercheCommandes.value.trim().toLowerCase();
    let visibles = 0;
    document.querySelectorAll(".carte-commande").forEach(carte => {
      const visibleStatut = filtre === "Toutes" ||
        (filtre === "En retard" ? carte.dataset.retard === "true" : carte.dataset.statut === filtre);
      const visible = visibleStatut && (!terme || carte.dataset.recherche.includes(terme));
      carte.classList.toggle("hidden", !visible);
      if (visible) visibles++;
    });
    document.getElementById("nombre-commandes").textContent = visibles;
  }
  filtreCommandes.addEventListener("change", filtrerCommandes);
  rechercheCommandes.addEventListener("input", filtrerCommandes);
}
function formulaireCommande(c) {
  c = c || {clienteId:"",habit:"",tissu:"",modele:"",dateReception:aujourdhui(),dateLivraison:"",prix:"",statut:"En attente"};
  const clients = chargerClients();
  const taux = chargerTaux();
  const tauxCommande = c.tauxChange > 0 ? Number(c.tauxChange) : taux.valeur;
  let html = `<form id="form-commande" data-id="${c.id||""}" data-photo="${echapper(c.photo||"")}">
    <label>Client<select name="clienteId" required>${clients.map(cl=>`<option value="${cl.id}" ${cl.id===c.clienteId?"selected":""}>${echapper(cl.nom)} (${cl.genre==="Homme"?"Homme":"Femme"})</option>`).join("")}</select></label>
    <div class="form-grid">
      <label>Type d'habit<input name="habit" required value="${echapper(c.habit)}"></label>
      <label>Tissu<input name="tissu" value="${echapper(c.tissu||"")}"></label>
    </div>
    <label>Modèle / détails<textarea name="modele">${echapper(c.modele||"")}</textarea></label>
    <div class="photo-modele">
      <label>Photo du modèle
        <input id="photo-modele" type="file" accept="image/*" capture="environment">
      </label>
      <img id="photo-modele-preview" class="hidden" alt="Aperçu du modèle">
    </div>
    <div class="form-grid">
      <label>Date de réception<input name="dateReception" type="date" value="${echapper(c.dateReception)}"></label>
      <label>Date de livraison<input name="dateLivraison" type="date" value="${echapper(c.dateLivraison||"")}"></label>
    </div>
    <div class="form-grid">
      <div class="currency-group">
        <label>Prix total en francs (FC)
          <input name="prix" class="prix-franc" type="number" min="0" step="0.01" required value="${echapper(c.prix)}">
        </label>
        <label>Équivalent en dollars ($)
          <input class="prix-dollar" type="number" min="0" step="0.01" value="${c.prix ? (Number(c.prix)/tauxCommande).toFixed(2) : ""}">
        </label>
      </div>
      <div class="currency-group">
        ${c.id
          ? `<label>Statut<select name="statut">${STATUTS.map(s=>`<option ${s===c.statut?"selected":""}>${s}</option>`).join("")}</select></label>`
          : `<label>Acompte en francs (FC)<input name="acompte" class="acompte-franc" type="number" min="0" step="0.01" value="0"></label>
             <label>Équivalent en dollars ($)<input class="acompte-dollar" type="number" min="0" step="0.01" value="0"></label>`}
      </div>
    </div>
    <div class="command-rate">
      <span>Taux utilisé : <b id="taux-commande-label">1 $ = ${money(tauxCommande)} FC</b></span>
      <label>Taux modifiable
        <input id="taux-commande" type="number" min="0.0001" step="0.0001" value="${tauxCommande}">
      </label>
      <button id="revenir-taux-auto" class="secondary small" type="button">Revenir au taux automatique</button>
    </div>
    <button type="submit">${c.id?"Modifier la commande":"Enregistrer la commande"}</button>
  </form>`;
  return html;
}
function activerFormCommande() {
  const form = document.getElementById("form-commande");
  if (!form) return;
  const photoInput = form.querySelector("#photo-modele");
  const photoPreview = form.querySelector("#photo-modele-preview");
  if (form.dataset.photo) {
    photoPreview.src = form.dataset.photo;
    photoPreview.classList.remove("hidden");
  }
  if (photoInput) {
    photoInput.addEventListener("change", () => {
      const fichier = photoInput.files && photoInput.files[0];
      if (!fichier) return;
      redimensionnerPhoto(fichier).then(resultat=>{
        form.dataset.photo=resultat;
        photoPreview.src=resultat;
        photoPreview.classList.remove("hidden");
      }).catch(erreur=>{
        photoInput.value="";
        alert(erreur.message);
      });
    });
  }
  const tauxInput = document.getElementById("taux-commande");
  const tauxLabel = document.getElementById("taux-commande-label");
  const prixFranc = form.querySelector(".prix-franc");
  const prixDollar = form.querySelector(".prix-dollar");
  const acompteFranc = form.querySelector(".acompte-franc");
  const acompteDollar = form.querySelector(".acompte-dollar");

  function tauxActuel() {
    return Math.max(0.0001, Number(tauxInput?.value) || 0);
  }
  function connecterMontants(franc, dollar) {
    if (!franc || !dollar) return;
    franc.addEventListener("input", () => {
      dollar.value = franc.value === "" ? "" : (Number(franc.value)/tauxActuel()).toFixed(2);
    });
    dollar.addEventListener("input", () => {
      franc.value = dollar.value === "" ? "" : (Number(dollar.value)*tauxActuel()).toFixed(2);
    });
  }
  connecterMontants(prixFranc, prixDollar);
  connecterMontants(acompteFranc, acompteDollar);
  if (tauxInput) {
    tauxInput.addEventListener("input", () => {
      const taux = tauxActuel();
      sauvegarderTaux(taux, true);
      if (tauxLabel) tauxLabel.textContent = `1 $ = ${money(taux)} FC`;
      if (prixFranc?.value) prixDollar.value = (Number(prixFranc.value)/taux).toFixed(2);
      if (acompteFranc?.value) acompteDollar.value = (Number(acompteFranc.value)/taux).toFixed(2);
    });
    const boutonAuto = document.getElementById("revenir-taux-auto");
    if (boutonAuto) boutonAuto.addEventListener("click", async () => {
      try {
        const tauxActuel = await obtenirTauxActuel();
        tauxInput.value = tauxActuel;
        tauxInput.dispatchEvent(new Event("input"));
        sauvegarderTaux(tauxActuel, false);
        if (tauxLabel) tauxLabel.textContent = `Taux automatique : 1 $ = ${money(tauxActuel)} FC`;
        toast("Taux automatique réactivé");
      } catch (_) {
        alert("Le taux automatique est inaccessible pour le moment. Vérifiez la connexion Internet.");
      }
    });
  }
  form.addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target;
    const commandes = chargerCommandes();
    const id = f.dataset.id ? Number(f.dataset.id) : identifiant();
    const existante = commandes.find(c => c.id === id);
    const acompte = Number(f.acompte?.value || 0);
    const data = {
      id, clienteId:Number(f.clienteId.value), habit:f.habit.value.trim(), tissu:f.tissu.value.trim(),
      modele:f.modele.value.trim(), dateReception:f.dateReception.value, dateLivraison:f.dateLivraison.value,
      prix:Number(f.prix.value), paiements:existante?.paiements || [],
      statut:f.statut?.value || existante?.statut || "En attente",
      photo:f.dataset.photo || "",
      tauxChange:Number(document.getElementById("taux-commande")?.value || chargerTaux().valeur)
    };
    if (!existante && acompte>0) data.paiements.push({date:aujourdhui(),montant:acompte,tauxChange:data.tauxChange});
    const index = commandes.findIndex(c => c.id === id);
    if (index>=0) commandes[index]=data; else commandes.push(data);
    sauverCommandes(commandes);
    window.dispatchEvent(new CustomEvent("yishka-commandes-upsert",{detail:data}));
    toast(index>=0?"Commande modifiée":"Commande enregistrée");
    afficherCommandes();
  });
}
function carteCommande(c) {
  const cl = chargerClients().find(x => x.id === c.clienteId);
  const paye = totalPaye(c);
  const reste = Math.max(0, Number(c.prix||0)-paye);
  const late = c.dateLivraison && c.dateLivraison < aujourdhui() && c.statut !== "Livré";
  const recherche = `${cl?.nom||""} ${c.habit||""} ${c.tissu||""} ${c.dateLivraison||""} ${c.dateReception||""} ${c.statut||""}`.toLowerCase();
  return `<div class="card carte-commande ${late?"danger-card":""}" data-recherche="${echapper(recherche)}" data-statut="${echapper(c.statut||"En attente")}" data-retard="${late?"true":"false"}">
    <div class="section-head"><h3>${echapper(cl?.nom||"Client inconnu")}</h3><span class="status ${late?"late":c.statut==="Livré"?"done":""}">${echapper(late?"En retard":c.statut)}</span></div>
    <div><b>${echapper(c.habit||"Habit")}</b></div>
    ${c.photo?`<img class="photo-modele-carte" src="${echapper(c.photo)}" alt="Modèle de ${echapper(c.habit||"l'habit")}">`:""}
    <div class="muted">Livraison : ${dateFr(c.dateLivraison)} · <b>${c.statut==="Livré"?"Livrée":echapper(texteLivraison(c.dateLivraison))}</b></div>
    <div>Prix : ${montantDouble(c.prix,c.tauxChange)} · Payé : ${money(paye)} FC</div>
    <div class="${reste?"rouge":"vert"}"><b>${reste?`Reste : ${montantDouble(reste,c.tauxChange)}`:"Soldé"}</b></div>
    ${(c.paiements||[]).length ? `<details style="margin-top:8px">
      <summary>Historique des paiements (${c.paiements.length})</summary>
      ${c.paiements.map(p=>`<div class="muted">${dateFr(p.date)} · ${montantDouble(p.montant,p.tauxChange)}<span class="${p.tauxChange?"":"muted"}">${p.tauxChange?" · Taux enregistré":" · Ancien taux"}</span></div>`).join("")}
    </details>` : ""}
    <div class="card-actions">
      <button class="secondary small" type="button" onclick="afficherFormCommande(${c.id})">Modifier</button>
      <button class="small" type="button" onclick="ajouterPaiement(${c.id})">+ Paiement</button>
      <button class="danger small" type="button" onclick="supprimerCommande(${c.id})">Supprimer</button>
    </div>
  </div>`;
}
function afficherFormCommande(id) {
  const c = chargerCommandes().find(o => o.id === id);
  if (!c) return;
  activerOnglet("btn-commandes");
  contenu.innerHTML = `<button class="back secondary" type="button" onclick="afficherCommandes()">← Retour aux commandes</button><div class="panel" style="max-width:700px">${formulaireCommande(c)}</div>`;
  activerFormCommande();
}
function supprimerCommande(id) {
  if (!confirm("Supprimer définitivement cette commande ?")) return;
  sauverCommandes(chargerCommandes().filter(c => c.id !== id));
  window.dispatchEvent(new CustomEvent("yishka-commandes-delete",{detail:id}));
  toast("Commande supprimée");
  afficherCommandes();
}
function ajouterPaiement(id) {
  const c = chargerCommandes().find(o => o.id === id);
  if (!c) return;
  const client = chargerClients().find(cl => cl.id === c.clienteId);
  const taux = chargerTaux();
  activerOnglet("btn-commandes");
  contenu.innerHTML = `<button class="back secondary" type="button" onclick="afficherCommandes()">← Retour aux commandes</button>
    <div class="panel" style="max-width:700px">
      <h2>Paiement - ${echapper(client?.nom || "Client")}</h2>
      <p>${echapper(c.habit || "Habit")} · Reste : <b>${montantDouble(Math.max(0, Number(c.prix||0)-totalPaye(c)),c.tauxChange)}</b></p>
      <form id="form-paiement">
        <div class="form-grid">
          <label>Montant reçu en francs (FC)
            <input name="paiementFranc" class="paiement-franc" type="number" min="0.01" step="0.01" required>
          </label>
          <label>Équivalent en dollars ($)
            <input name="paiementDollar" class="paiement-dollar" type="number" min="0.01" step="0.01" required>
          </label>
        </div>
        <div class="command-rate">
          <span>Taux utilisé : <b id="taux-paiement-label">1 $ = ${money(taux.valeur)} FC</b></span>
          <label>Taux modifiable
            <input id="taux-paiement" type="number" min="0.0001" step="0.0001" value="${taux.valeur}">
          </label>
          <button id="revenir-taux-paiement-auto" class="secondary small" type="button">Revenir au taux automatique</button>
        </div>
        <button type="submit">Enregistrer le paiement</button>
      </form>
    </div>`;

  const franc = document.querySelector(".paiement-franc");
  const dollar = document.querySelector(".paiement-dollar");
  const tauxInput = document.getElementById("taux-paiement");
  function getTaux() { return Math.max(0.0001, Number(tauxInput.value)||0); }
  franc.addEventListener("input", () => { dollar.value = franc.value === "" ? "" : (Number(franc.value)/getTaux()).toFixed(2); });
  dollar.addEventListener("input", () => { franc.value = dollar.value === "" ? "" : (Number(dollar.value)*getTaux()).toFixed(2); });
  tauxInput.addEventListener("input", () => {
    const tauxActuel = getTaux();
    sauvegarderTaux(tauxActuel, true);
    document.getElementById("taux-paiement-label").textContent = `1 $ = ${money(tauxActuel)} FC`;
    if (franc.value) dollar.value = (Number(franc.value)/tauxActuel).toFixed(2);
  });
  document.getElementById("revenir-taux-paiement-auto").addEventListener("click", async () => {
    try {
      const tauxActuel = await obtenirTauxActuel();
      tauxInput.value = tauxActuel;
      tauxInput.dispatchEvent(new Event("input"));
      sauvegarderTaux(tauxActuel, false);
      toast("Taux automatique réactivé");
    } catch (_) {
      alert("Le taux automatique est inaccessible pour le moment. Vérifiez la connexion Internet.");
    }
  });
  document.getElementById("form-paiement").addEventListener("submit", e => {
    e.preventDefault();
    const montant = Number(franc.value);
    if (!(montant>0)) return;
    const commandes = chargerCommandes();
    const commande = commandes.find(o => o.id === id);
    commande.paiements = commande.paiements || [];
    commande.paiements.push({date:aujourdhui(),montant,tauxChange:getTaux()});
    sauverCommandes(commandes);
    window.dispatchEvent(new CustomEvent("yishka-commandes-upsert",{detail:commande}));
    toast("Paiement enregistré");
    afficherCommandes();
  });
}

function restaurerSauvegardeAutomatique() {
  const snapshot = lireSauvegardeAutomatique();
  if (!snapshot || !Array.isArray(snapshot.clients) || !Array.isArray(snapshot.commandes)) {
    alert("Aucune sauvegarde automatique disponible.");
    return;
  }
  if (!confirm("Restaurer la dernière sauvegarde automatique locale ? Les données actuelles seront remplacées.")) return;
  sauverClients(snapshot.clients);
  sauverCommandes(snapshot.commandes);
  if (snapshot.tauxChange?.valeur) {
    sauvegarderTaux(Number(snapshot.tauxChange.valeur), snapshot.tauxChange.manuel === true);
  }
  toast("Sauvegarde automatique restaurée");
  afficherTableau();
}

function exporterDonnees() {
  const contenuExport = {
    version:1,
    exporteLe:new Date().toISOString(),
    clients:chargerClients(),
    commandes:chargerCommandes(),
    tauxChange:chargerTaux()
  };
  const blob = new Blob([JSON.stringify(contenuExport,null,2)],{type:"application/json"});
  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href=url;
  lien.download=`yishka-couture-${aujourdhui()}.json`;
  lien.click();
  URL.revokeObjectURL(url);
  localStorage.setItem("yishkaDerniereSauvegarde", new Date().toISOString());
  toast("Sauvegarde exportée");
}
function importerDonnees(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!Array.isArray(data.clients)||!Array.isArray(data.commandes)) throw new Error("Format invalide");
      sauverClients(data.clients);
      sauverCommandes(data.commandes);
      localStorage.setItem("yishkaDerniereSauvegarde", new Date().toISOString());
      if (data.tauxChange?.valeur) sauvegarderTaux(Number(data.tauxChange.valeur), data.tauxChange.manuel===true);
      toast("Sauvegarde importée");
      afficherTableau();
    } catch (_) { alert("Ce fichier de sauvegarde n'est pas valide."); }
  };
  reader.readAsText(file);
  event.target.value="";
}

window.afficherClients=afficherClients;
window.afficherFicheCliente=afficherFicheCliente;
window.modifierClient=modifierClient;
window.supprimerClient=supprimerClient;
window.afficherCommandes=afficherCommandes;
window.afficherFormCommande=afficherFormCommande;
window.supprimerCommande=supprimerCommande;
window.ajouterPaiement=ajouterPaiement;

document.getElementById("btn-tableau").addEventListener("click",afficherTableau);
document.getElementById("btn-clients").addEventListener("click",afficherClients);
document.getElementById("btn-commandes").addEventListener("click",afficherCommandes);
document.getElementById("import-fichier").addEventListener("change",importerDonnees);

let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  document.getElementById("btn-install").classList.remove("hidden");
});
const appareilApple = /iPhone|iPad|iPod/i.test(navigator.userAgent);
const appareilAndroid = /Android/i.test(navigator.userAgent);
if (appareilApple) document.getElementById("btn-install").classList.remove("hidden");
document.getElementById("btn-install").addEventListener("click", async () => {
  if (!deferredInstallPrompt) {
    if (appareilApple) {
      alert("Sur iPhone Safari : touchez Partager, puis « Sur l'écran d'accueil ».");
    } else if (appareilAndroid) {
      alert("Sur Android Chrome : ouvrez le menu ⋮, puis « Ajouter à l'écran d'accueil » ou « Installer l'application ».");
    } else {
      alert("Dans Chrome ou Edge : ouvrez le menu du navigateur, puis « Installer l'application ».");
    }
    return;
  }
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt=null;
  document.getElementById("btn-install").classList.add("hidden");
});
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(()=>{}));
}

function actualiserStatutReseau() {
  const statut = document.getElementById("statut-reseau");
  if (!statut) return;
  const enLigne = navigator.onLine;
  statut.textContent = enLigne ? "En ligne" : "Hors ligne";
  statut.classList.toggle("offline", !enLigne);
}
window.addEventListener("online", actualiserStatutReseau);
window.addEventListener("offline", actualiserStatutReseau);

function firebaseEstConfigure() {
  const config = window.YISHKA_FIREBASE_CONFIG;
  if (!config) return false;
  const champs = ["apiKey","authDomain","projectId","storageBucket","messagingSenderId","appId"];
  return champs.every(champ =>
    typeof config[champ] === "string" &&
    config[champ].trim() !== "" &&
    !config[champ].includes("REMPLACER_ICI")
  );
}

function actualiserStatutSynchronisation() {
  const statut = document.getElementById("statut-synchronisation");
  if (!statut) return;
  if (firebaseEstConfigure()) {
    statut.textContent = "Configuration Firebase détectée";
    statut.classList.add("ready");
  } else {
    statut.textContent = "Synchronisation non configurée";
    statut.classList.remove("ready");
  }
  window.YISHKA_FIREBASE_ACTIVE = firebaseEstConfigure();
}

function appliquerTheme(theme) {
  const themesAutorises = ["clair","sombre","vibrant"];
  if (!themesAutorises.includes(theme)) theme = "clair";
  document.body.classList.remove("dark-theme","vibrant-theme");
  if (theme === "sombre") document.body.classList.add("dark-theme");
  if (theme === "vibrant") document.body.classList.add("vibrant-theme");
  localStorage.setItem("yishkaTheme", theme);
  const select = document.getElementById("theme-select");
  if (select) select.value = theme;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", theme === "sombre" ? "#11173a" : theme === "vibrant" ? "#9d174d" : "#fffaf6");
  window.dispatchEvent(new CustomEvent("yishka-reglages-change"));
}

const themeInitial = localStorage.getItem("yishkaTheme") || "clair";
appliquerTheme(themeInitial);
document.getElementById("theme-select").addEventListener("change", event => appliquerTheme(event.target.value));

mettreAJourTauxDefaut();
creerSauvegardeAutomatique();
afficherTableau();
actualiserStatutReseau();
actualiserStatutSynchronisation();

window.addEventListener("yishka-data-updated",()=>{
  const themeEnregistre=localStorage.getItem("yishkaTheme");
  if (themeEnregistre && document.body.classList.contains("dark-theme") !== (themeEnregistre==="sombre")) {
    document.body.classList.toggle("dark-theme",themeEnregistre==="sombre");
  }
  if (themeEnregistre==="vibrant") {
    document.body.classList.add("vibrant-theme");
  } else {
    document.body.classList.remove("vibrant-theme");
  }
  const formulaireActif=document.querySelector("#contenu form[data-dirty='true'], #contenu form:has(input:focus, textarea:focus, select:focus)");
  if (formulaireActif) {
    document.getElementById("new-data-banner")?.classList.remove("hidden");
  } else {
    actualiserVueApresSynchronisation();
  }
});

const contenuPrincipal=document.getElementById("contenu");
contenuPrincipal?.addEventListener("input",event=>{
  const form=event.target.closest("form");
  if (form) form.dataset.dirty="true";
});
contenuPrincipal?.addEventListener("change",event=>{
  const form=event.target.closest("form");
  if (form) form.dataset.dirty="true";
});

function actualiserVueApresSynchronisation() {
  document.getElementById("new-data-banner")?.classList.add("hidden");
  if (document.getElementById("btn-clients")?.classList.contains("active")) afficherClients();
  else if (document.getElementById("btn-commandes")?.classList.contains("active")) afficherCommandes();
  else afficherTableau();
}

document.getElementById("btn-refresh-data")?.addEventListener("click",actualiserVueApresSynchronisation);
