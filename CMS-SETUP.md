LIMBO — CMS
===========

Pannello: https://limbo-website.pages.dev/admin/ (Sveltia CMS, compatibile con la configurazione Decap).
Configurazione: admin/config.yml. Anteprime: admin/preview.js + admin/preview.css.
Ogni salvataggio crea un commit su GitHub (oiboy200/limbo-website, branch main) e Cloudflare Pages ripubblica il sito.

LINGUE
- "Traduci" (i18n: true): il campo si compila separatamente in IT e in EN.
- "Duplica" (i18n: duplicate): immagini, link, slug, interruttori → si modificano solo in italiano e valgono per entrambe le lingue.
- Strumento di supporto: /admin/translate.html (traduzione automatica IT → EN da rileggere).

LOGIN (Cloudflare Worker: cloudflare/limbo-cms-auth.js)
Il CMS usa un'app OAuth GitHub tramite il Worker https://limbo-cms-auth.giovanniongaro86.workers.dev
Variabili del Worker (Cloudflare → Workers → limbo-cms-auth → Settings → Variables and Secrets):
- GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET   (obbligatorie, segrete)
- ALLOWED_ORIGINS   (facoltativa) domini aggiuntivi autorizzati, separati da virgola,
                     es. https://www.limbocornici.it  — da aggiungere quando si collega il dominio
- GITHUB_SCOPE      (facoltativa) predefinito "public_repo" (sufficiente finché il repository è pubblico).
                     Impostare "repo" solo se il repository diventa privato.
Callback dell'app OAuth su GitHub: https://limbo-cms-auth.giovanniongaro86.workers.dev/callback

Il Worker NON si aggiorna con il push su GitHub: dopo una modifica di cloudflare/limbo-cms-auth.js
va ripubblicato a mano (dashboard Cloudflare → Edit code → incolla → Deploy, oppure wrangler).

DOMINIO DEFINITIVO
Quando il dominio (es. limbocornici.it) viene collegato a Cloudflare Pages:
1. aggiungerlo in ALLOWED_ORIGINS del Worker;
2. aggiornare site_url e display_url in admin/config.yml.

AUTENTICAZIONE SICURA (GitHub App limitata al solo repository LIMBO)
Procedura completa, correzione urgente del Worker attuale e migrazione: cloudflare/README.md
