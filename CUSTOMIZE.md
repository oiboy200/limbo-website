LIMBO WEBSITE — COME PERSONALIZZARLO

1) TESTI E IMMAGINI
Si modificano dal CMS (/admin) oppure direttamente nei file JSON in content/it e content/en.
Non serve toccare l'HTML: ogni elemento della pagina è collegato a un campo JSON tramite
gli attributi data-c, data-c-title, data-c-html, data-c-src, data-c-alt, data-c-href.
Nei titoli grandi: "a capo" = nuova riga, "®" viene mostrato come esponente.

2) IMMAGINI
- Foto dei progetti: limbo_web_assets/ (WebP, max ~1900 px sul lato lungo).
- Nuove immagini dal CMS: uploads/.
Consigli: WebP o JPG per le foto (evitare PNG pesanti), 1800–2400 px sul lato lungo.

3) FONT E DIMENSIONI
Il sito usa Inter (Google Fonts), importato nella prima riga di styles.css.
Le dimensioni sono scritte direttamente nelle singole regole di styles.css (non esistono
variabili centralizzate per le dimensioni): cercare la classe interessata, es. .hero-copy,
.page-title, .page-lead, .home-custom h2. Le regole per smartphone sono nei blocchi
@media(max-width:760px).

4) COLORI E SPAZIATURE
In cima a styles.css: --yellow, --ink, --paper, --pad.

5) DOPO AVER MODIFICATO CSS O JS
Aggiornare il numero di versione ?v=… nei tag <link>/<script> di tutte le pagine HTML,
così i browser scaricano subito la nuova versione.
