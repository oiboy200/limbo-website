# LIMBO CMS — autenticazione GitHub

Ci sono due Worker Cloudflare. Nessuno dei due si aggiorna con un push su GitHub: si pubblicano a mano.

| Worker | Uso | Codice |
|---|---|---|
| `limbo-cms-auth` | CMS di **produzione** (oggi) — OAuth App | `cloudflare/limbo-cms-auth.js` |
| `limbo-cms-auth-v2` | CMS dell'**anteprima**, poi anche di produzione — GitHub App limitata al solo repository LIMBO | Worker ufficiale `sveltia/sveltia-cms-auth` |

Regola generale: Client Secret e token **non** vanno mai scritti in file del repository, in chat o in email.
Si inseriscono solo nella dashboard Cloudflare come variabili di tipo **Secret**.

---

## C — Correzione urgente del Worker di produzione (`limbo-cms-auth`)

La versione oggi online invia il token GitHub a qualunque sito che apra il popup di login.
`cloudflare/limbo-cms-auth.js` (in questo branch) lo consegna solo ai domini autorizzati.

1. Cloudflare dashboard → **Workers & Pages** → `limbo-cms-auth`.
2. **Settings → Variables and Secrets**: verifica che `GITHUB_CLIENT_ID` e `GITHUB_CLIENT_SECRET` esistano (non toccarli).
3. **Edit code** → sostituisci tutto il contenuto con quello di `cloudflare/limbo-cms-auth.js` → **Deploy**.
4. Verifica: apri `https://limbo-cms-auth.giovanniongaro86.workers.dev/auth`. L'indirizzo GitHub a cui vieni
   rimandato deve contenere `scope=public_repo` (prima era `scope=repo`). Chiudi la pagina senza autorizzare.
5. Verifica il CMS di produzione: `https://limbo-website.pages.dev/admin/` → Accedi con GitHub → deve entrare.
   Se qualcosa non va: Worker → **Deployments** → **Rollback** alla versione precedente.

Effetto collaterale previsto: smette di funzionare la rotta `/login` usata solo dall'editor sperimentale del
branch `feature/limbo-visual-cms` (che è comunque già rotto).

---

## A — Creare la GitHub App "LIMBO CMS"

GitHub → **Settings → Developer settings → GitHub Apps → New GitHub App**

- **GitHub App name**: `LIMBO CMS` (o simile)
- **Homepage URL**: `https://limbo-website.pages.dev`
- **Callback URL**: `https://limbo-cms-auth-v2.giovanniongaro86.workers.dev/callback`
- **Expire user authorization tokens**: ✅ attivo (il CMS rinnova il token da solo)
- **Request user authorization (OAuth) during installation**: ❌
- **Enable Device Flow**: ❌
- **Webhook → Active**: ❌
- **Repository permissions**:
  - **Contents**: Read and write
  - **Metadata**: Read-only (obbligatorio, viene impostato da solo)
  - tutto il resto: **No access** (Pull requests non serve: non usiamo il flusso editoriale)
- **Where can this GitHub App be installed?**: **Only on this account**

Dopo **Create GitHub App**:
1. Annota il **Client ID** (non è segreto).
2. **Generate a new client secret** → copialo subito: servirà solo nel passo B, come Secret su Cloudflare.
3. **Install App** → il tuo account → **Only select repositories** → `oiboy200/limbo-website` → **Install**.

Risultato: il token che il CMS riceve può leggere e scrivere **solo** i file del repository LIMBO,
e solo se chi fa login ha già accesso in scrittura a quel repository.

---

## B — Pubblicare il Worker `limbo-cms-auth-v2`

1. Cloudflare → **Workers & Pages → Create → Create Worker** → nome **`limbo-cms-auth-v2`** → **Deploy**
   (l'URL deve risultare `https://limbo-cms-auth-v2.giovanniongaro86.workers.dev`, già impostato nel CMS dell'anteprima).
   Poi **Edit code** → sostituisci tutto con il contenuto di `cloudflare/sveltia-cms-auth.js` → **Deploy**.
   Il file è il Worker ufficiale `sveltia/sveltia-cms-auth` (commit fissato, vedi intestazione) con una sola
   modifica LIMBO: se `ALLOWED_DOMAINS` manca, rifiuta il login invece di consegnare il token a qualunque sito.
   (Non usare il pulsante "Deploy to Cloudflare" del progetto originale: crea una copia del repository nel tuo
   GitHub e collega Cloudflare al tuo account GitHub, permessi che non servono.)
2. Worker → **Settings → Variables and Secrets** → aggiungi:
   - `GITHUB_CLIENT_ID` = Client ID della GitHub App (tipo Text)
   - `GITHUB_CLIENT_SECRET` = Client secret della GitHub App (tipo **Secret**)
   - `ALLOWED_DOMAINS` = `limbo-website.pages.dev, *.limbo-website.pages.dev` (tipo Text)
     **Obbligatorio per noi**: senza questa variabile il Worker consegnerebbe il token a qualunque sito.
     Quando collegherai il dominio definitivo, aggiungilo all'elenco (es. `, limbocornici.it, www.limbocornici.it`).
3. **Deploy** (le variabili si applicano al deploy successivo).
4. Verifica: `https://limbo-cms-auth-v2.giovanniongaro86.workers.dev/auth` deve rimandare a GitHub
   con il `client_id` della GitHub App (chiudi senza autorizzare).

Note di sicurezza:
- Il Worker v2 non limita il login a utenti specifici: entra chiunque abbia accesso in scrittura al repository.
  Tieni l'elenco dei collaboratori GitHub del repository al minimo.
- Il refresh token (valido 6 mesi) va trattato come una password: chi lo ottiene può rinnovare l'accesso.
  Fai logout dal CMS sui computer condivisi.

---

## D — Dopo i test sull'anteprima

1. In `admin/config.yml` (ramo `main`): `base_url: https://limbo-cms-auth-v2.giovanniongaro86.workers.dev`,
   `branch: main`, `site_url`/`display_url` di produzione.
2. Verificare il login dal CMS di produzione.
3. Revocare la vecchia OAuth App: GitHub → Settings → Developer settings → OAuth Apps → app LIMBO →
   **Revoke all user tokens**, poi eliminarla; GitHub → Settings → Applications → Authorized OAuth Apps → revoca.
4. Eliminare il Worker `limbo-cms-auth` e il file `cloudflare/limbo-cms-auth.js`.
