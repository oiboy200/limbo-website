LIMBO — WEBSITE

Sito statico (HTML + CSS + JS, nessuna build) pubblicato su Cloudflare Pages:
https://limbo-website.pages.dev  — ogni push su "main" viene pubblicato automaticamente.

STRUTTURA
- index.html, projects.html, project-japan.html (scheda progetto: ?project=slug),
  about.html, custom.html, contact.html
- styles.css        grafica e responsive (variabili in cima e in "QUICK TYPE CONTROLS")
- site.js           animazioni (logo, zoom laboratorio, scroll Lenis) + caricamento contenuti
- content/{it,en}/  TUTTI i testi e le immagini del sito, per lingua (gestiti dal CMS)
    site.json               menu, footer, social, etichette scheda progetto
    pages/*.json            homepage, progetti, about, custom, contatti (+ SEO)
    projects.json           progetti
    custom-gallery.json     archivio immagini della pagina Custom
- content/shared-media.json   logo
- content/_retired/        testi del vecchio CMS mai mostrati sul sito (solo archivio)
- limbo_web_assets/        immagini WebP ottimizzate dei progetti
- uploads/                 immagini caricate dal CMS
- admin/                   CMS (Sveltia) → /admin
- cloudflare/              Worker per il login GitHub del CMS (vedi CMS-SETUP.md)

COME FUNZIONANO I CONTENUTI
Nell'HTML ogni elemento modificabile dichiara da dove prende il contenuto, ad esempio
  <p data-c="page.hero.intro">…</p>
"page." = file della pagina corrente, "site." = content/{lingua}/site.json.
Il testo scritto nell'HTML è solo un'alternativa di riserva: il testo vero è nel JSON.

TEST IN LOCALE
Serve un server locale (i JSON non si caricano aprendo il file direttamente), ad esempio:
  python3 -m http.server 8080      e poi  http://localhost:8080
