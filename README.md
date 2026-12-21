# Budget du foyer

Appli de budget de Quentin et Juliette, installable sur iPhone (Safari › Partager › Sur l'écran d'accueil).
Données partagées en temps réel via Supabase ; seuls les deux comptes du foyer y ont accès (règles RLS).

- `index.html`, `app.js`, `db.js`, `sw.js`… : l'appli (servie par GitHub Pages).
- `config.js` : adresse du projet Supabase et clé publique « anon ».
- `supabase/schema.sql` : tables et règles de sécurité, à coller dans Supabase › SQL Editor.
- `INSTALLATION.md` : guide pas à pas.

Aucune donnée personnelle n'est stockée dans ce dépôt.
