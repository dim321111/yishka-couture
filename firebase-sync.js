import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  getMessaging,
  getToken,
  isSupported,
  onMessage
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js";

const config = window.YISHKA_FIREBASE_CONFIG;
const configReady = config && [
  "apiKey","authDomain","projectId","storageBucket","messagingSenderId","appId"
].every(key => config[key] && !config[key].includes("REMPLACER_ICI"));

if (!configReady) {
  window.YISHKA_FIREBASE_ACTIVE = false;
} else {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = initializeFirestore(app,{
    localCache:persistentLocalCache({
      tabManager:persistentMultipleTabManager()
    })
  });

  setPersistence(auth,browserLocalPersistence).catch(() => {});

  let uid = null;
  let stopClients = null;
  let stopCommandes = null;
  let stopReglages = null;
  let pendingWrites = new Set();

  const overlay = document.getElementById("auth-overlay");
  const authForm = document.getElementById("auth-form");
  const authMessage = document.getElementById("auth-message");
  const logoutButton = document.getElementById("btn-logout");
  const syncStatus = document.getElementById("statut-synchronisation");

  function setSyncStatus(text,ready=false,detail="") {
    if (!syncStatus) return;
    syncStatus.textContent=text;
    syncStatus.classList.toggle("ready",ready);
    syncStatus.classList.toggle("error",text==="Erreur de synchronisation");
    syncStatus.title=detail;
  }

  function rafraichirApplication() {
    window.dispatchEvent(new CustomEvent("yishka-data-updated"));
  }

  function lireLocale(key,defaut) {
    try { return JSON.parse(localStorage.getItem(key)||JSON.stringify(defaut)); }
    catch (_) { return defaut; }
  }

  async function migrerDepuisLocalStorage(uidActuel) {
    const clients = lireLocale("clients",[]);
    const commandes = lireLocale("commandes",[]);
    const batch = writeBatch(db);

    clients.forEach(client => {
      if (client.id !== undefined) {
        batch.set(doc(db,"users",uidActuel,"clients",String(client.id)),{
          ...client,
          modifieLe:serverTimestamp()
        });
      }
    });
    commandes.forEach(commande => {
      if (commande.id !== undefined) {
        batch.set(doc(db,"users",uidActuel,"commandes",String(commande.id)),{
          ...commande,
          modifieLe:serverTimestamp()
        });
      }
    });

    batch.set(doc(db,"users",uidActuel,"reglages","principal"),{
      migrationTerminee:true,
      tauxChange:Number(localStorage.getItem("tauxChange")||0),
      tauxChangeManuel:localStorage.getItem("tauxChangeManuel")==="true",
      theme:localStorage.getItem("yishkaTheme")||"clair",
      modifieLe:serverTimestamp()
    });
    await batch.commit();
  }

  async function verifierMigration(uidActuel) {
    const reglagesRef = doc(db,"users",uidActuel,"reglages","principal");
    const reglagesSnap = await getDoc(reglagesRef);
    if (reglagesSnap.exists() && reglagesSnap.data().migrationTerminee===true) return;

    const [clientsSnap,commandesSnap] = await Promise.all([
      getDocs(collection(db,"users",uidActuel,"clients")),
      getDocs(collection(db,"users",uidActuel,"commandes"))
    ]);
    const distantADesDonnees = !clientsSnap.empty || !commandesSnap.empty;
    const clientsLocaux = lireLocale("clients",[]);
    const commandesLocales = lireLocale("commandes",[]);

    if (!distantADesDonnees && (clientsLocaux.length || commandesLocales.length)) {
      if (confirm("Importer les données locales actuelles vers Firebase pour la première synchronisation ?")) {
        await migrerDepuisLocalStorage(uidActuel);
      } else {
        await setDoc(reglagesRef,{
          migrationTerminee:true,
          modifieLe:serverTimestamp()
        },{merge:true});
      }
    } else {
      await setDoc(reglagesRef,{
        migrationTerminee:true,
        modifieLe:serverTimestamp()
      },{merge:true});
    }
  }

  async function enregistrerDocument(nom,document) {
    if (!uid || !document || document.id===undefined) return;
    pendingWrites.add(nom);
    setSyncStatus("Synchronisation...",false);
    try {
      await setDoc(doc(db,"users",uid,nom,String(document.id)),{
        ...document,
        modifieLe:serverTimestamp()
      });
      pendingWrites.delete(nom);
      if (!pendingWrites.size && navigator.onLine) setSyncStatus("Synchronisé",true);
    } catch (erreur) {
      pendingWrites.delete(nom);
      setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
    }
  }

  async function supprimerDocument(nom,id) {
    if (!uid || id===undefined) return;
    pendingWrites.add(nom);
    setSyncStatus("Synchronisation...",false);
    try {
      await deleteDoc(doc(db,"users",uid,nom,String(id)));
      pendingWrites.delete(nom);
      if (!pendingWrites.size && navigator.onLine) setSyncStatus("Synchronisé",true);
    } catch (erreur) {
      pendingWrites.delete(nom);
      setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
    }
  }

  async function synchroniserReglages() {
    if (!uid) return;
    try {
      await setDoc(doc(db,"users",uid,"reglages","principal"),{
        tauxChange:Number(localStorage.getItem("tauxChange")||0),
        tauxChangeManuel:localStorage.getItem("tauxChangeManuel")==="true",
        theme:localStorage.getItem("yishkaTheme")||"clair",
        modifieLe:serverTimestamp()
      },{merge:true});
    } catch (erreur) {
      setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
    }
  }

  async function activerWebPush() {
    try {
      const supporte=await isSupported();
      if (!supporte || !("serviceWorker" in navigator)) return false;
      if (!config.vapidKey) return false;
      if (Notification.permission==="default") {
        const permission=await Notification.requestPermission();
        if (permission!=="granted") return false;
      } else if (Notification.permission==="denied") {
        return false;
      }

      const registration=await navigator.serviceWorker.ready;
      const messaging=getMessaging(app);
      const token=await getToken(messaging,{
        vapidKey:config.vapidKey,
        serviceWorkerRegistration:registration
      });
      if (!token || !uid) return false;

      await setDoc(doc(db,"users",uid,"notifications","webpush"),{
        token,
        navigateur:navigator.userAgent,
        modifieLe:serverTimestamp()
      },{merge:true});

      onMessage(messaging,payload=>{
        if (Notification.permission==="granted") {
          new Notification(payload.notification?.title||"Yishka Couture",{
            body:payload.notification?.body||"Nouvelle notification",
            icon:"./yishka-couture-logo.png"
          });
        }
      });
      return true;
    } catch (erreur) {
      setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
      return false;
    }
  }

  function ecouterFirestore(uidActuel) {
    stopClients = onSnapshot(collection(db,"users",uidActuel,"clients"),snapshot=>{
      const clients = snapshot.docs.map(item=>{
        const data=item.data();
        return {id:Number(item.id)||item.id,...data};
      },erreur=>{
        setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
      });
      localStorage.setItem("clients",JSON.stringify(clients));
      if (snapshot.metadata.hasPendingWrites) pendingWrites.add("snapshot-clients");
      else pendingWrites.delete("snapshot-clients");
      if (!navigator.onLine) setSyncStatus("Hors ligne – sera synchronisé plus tard",false);
      else if (!pendingWrites.size) setSyncStatus("Synchronisé",true);
      rafraichirApplication();
    });

    stopCommandes = onSnapshot(collection(db,"users",uidActuel,"commandes"),snapshot=>{
      const commandes = snapshot.docs.map(item=>{
        const data=item.data();
        return {id:Number(item.id)||item.id,...data};
      },erreur=>{
        setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
      });
      localStorage.setItem("commandes",JSON.stringify(commandes));
      if (snapshot.metadata.hasPendingWrites) pendingWrites.add("snapshot-commandes");
      else pendingWrites.delete("snapshot-commandes");
      if (!navigator.onLine) setSyncStatus("Hors ligne – sera synchronisé plus tard",false);
      else if (!pendingWrites.size) setSyncStatus("Synchronisé",true);
      rafraichirApplication();
    });


    stopReglages = onSnapshot(doc(db,"users",uidActuel,"reglages","principal"),snapshot=>{
      if (!snapshot.exists()) return;
      const data=snapshot.data();
      if (Number(data.tauxChange)>0) {
        localStorage.setItem("tauxChange",String(data.tauxChange));
        localStorage.setItem("tauxChangeManuel",data.tauxChangeManuel?"true":"false");
      }
      if (data.theme) localStorage.setItem("yishkaTheme",data.theme);
      rafraichirApplication();
    },erreur=>{
      setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
    });
  }

  function arreterEcoute() {
    if (stopClients) stopClients();
    if (stopCommandes) stopCommandes();
    if (stopReglages) stopReglages();
  }

  onAuthStateChanged(auth,async utilisateur=>{
    arreterEcoute();
    if (!utilisateur) {
      uid=null;
      pendingWrites.clear();
      overlay?.classList.remove("hidden");
      logoutButton?.classList.add("hidden");
      setSyncStatus(navigator.onLine?"Mode local – connexion requise":"Hors ligne – sera synchronisé plus tard",false);
      return;
    }

    uid=utilisateur.uid;
    overlay?.classList.add("hidden");
    logoutButton?.classList.remove("hidden");
    setSyncStatus("Synchronisation...",false);
    try {
      await verifierMigration(uid);
      ecouterFirestore(uid);
      activerWebPush();
    } catch (erreur) {
      setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
    }
  });

  authForm?.addEventListener("submit",async event=>{
    event.preventDefault();
    const email=document.getElementById("auth-email").value.trim();
    const password=document.getElementById("auth-password").value;
    authMessage.textContent="Connexion...";
    try { await signInWithEmailAndPassword(auth,email,password); }
    catch (_) { authMessage.textContent="Email ou mot de passe incorrect."; }
  });

  logoutButton?.addEventListener("click",async()=>{
    if (!confirm("Se déconnecter effacera les clients, commandes et sauvegardes locales sur cet appareil. Continuer ?")) return;
    localStorage.removeItem("clients");
    localStorage.removeItem("commandes");
    localStorage.removeItem("yishkaSauvegardeAutomatique");
    localStorage.removeItem("yishkaDerniereSauvegarde");
    localStorage.removeItem("historique");
    await signOut(auth);
    window.location.reload();
  });

  window.addEventListener("yishka-client-upsert",event=>{
    enregistrerDocument("clients",event.detail).catch(erreur=>{
      setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
    });
  });
  window.addEventListener("yishka-client-delete",event=>{
    supprimerDocument("clients",event.detail).catch(erreur=>{
      setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
    });
  });
  window.addEventListener("yishka-commandes-upsert",event=>{
    enregistrerDocument("commandes",event.detail).catch(erreur=>{
      setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
    });
  });
  window.addEventListener("yishka-commandes-delete",event=>{
    supprimerDocument("commandes",event.detail).catch(erreur=>{
      setSyncStatus("Erreur de synchronisation",false,`${erreur.code||"Erreur"} : ${erreur.message||erreur}`);
    });
  });
  window.addEventListener("yishka-reglages-change",()=>{
    synchroniserReglages();
  });
  window.addEventListener("offline",()=>{
    setSyncStatus("Hors ligne – sera synchronisé plus tard",false);
  });
  window.addEventListener("online",()=>{
    if (uid) setSyncStatus(pendingWrites.size?"Hors ligne – sera synchronisé plus tard":"Synchronisé",pendingWrites.size===0);
  });

  window.YISHKA_FIREBASE_ACTIVE=true;
}
