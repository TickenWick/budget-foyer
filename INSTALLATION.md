# Installer l'appli Budget du foyer (sans être développeur)

Compter environ 45 minutes. Tout est gratuit. Il faut un ordinateur pour les étapes 1 à 5,
puis les deux iPhone pour l'étape 6.

Vous allez créer :
- un **projet Supabase** : la base de données, qui garde vos chiffres et les partage entre vos deux téléphones ;
- un **site GitHub Pages** : l'adresse internet de l'appli, à ajouter sur l'écran d'accueil des iPhone.

> ⚠️ Ne mettez **jamais** en ligne `budget-donnees.json`, vos relevés PDF ni le dossier `reference/`.
> Seul le contenu du dossier **`app`** va sur GitHub.

---

## Étape 1 : créer le projet Supabase

1. Allez sur **supabase.com** › **Start your project**, et créez un compte (le plus simple : « Continue with GitHub »
   après l'étape 4, ou avec votre e-mail).
2. **New project** :
   - *Name* : `budget-foyer`
   - *Database password* : cliquez sur **Generate a password** et gardez-le dans votre gestionnaire de mots de passe
     (il ne servira normalement plus).
   - *Region* : **West EU (Paris)** (ou la plus proche).
   - Plan : **Free**.
3. Cliquez **Create new project** et attendez 1 à 2 minutes que le projet soit prêt.

## Étape 2 : coller le SQL

1. Dans le menu de gauche : **SQL Editor** › **New query**.
2. Ouvrez le fichier `supabase/schema.sql` avec un éditeur de texte (TextEdit sur Mac, Bloc-notes sur PC),
   **sélectionnez tout**, copiez, et collez dans la page Supabase.
3. Cliquez **Run** (en bas à droite). Le message attendu est *Success. No rows returned*.
   Si Supabase affiche un avertissement sur des opérations « destructives », confirmez : le script
   ne supprime aucune donnée et peut être relancé sans risque.
4. Vérification : menu **Table Editor** : les tables `docs`, `households`, `household_members` et
   `household_invites` apparaissent, chacune avec la mention RLS activée.

## Étape 3 : récupérer l'adresse et la clé publique

1. Menu **Project Settings** (roue dentée) › **API** (selon la version : **Data API** et **API Keys**).
2. Notez :
   - **Project URL**, du type `https://abcdefgh.supabase.co`
   - la clé **anon public** (longue suite de caractères commençant par `eyJ…`), ou, si Supabase la propose,
     la **publishable key** (`sb_publishable_…`). Les deux fonctionnent.
3. ⛔ Ne copiez jamais la clé **service_role** ni la clé **secret**.

La clé anon est faite pour être publique : sans connexion, elle ne donne accès à rien (les règles RLS
de l'étape 2 réservent les données aux deux membres du foyer).

## Étape 4 : mettre l'appli en ligne (GitHub Pages)

1. Créez un compte sur **github.com** (gratuit) et choisissez un nom d'utilisateur ; ci-dessous, `pseudo`.
2. En haut à droite **+** › **New repository** :
   - *Repository name* : `budget-foyer`
   - **Public** (GitHub Pages est gratuit seulement pour les dépôts publics ; seul le code est public,
     jamais vos données, qui restent dans Supabase).
   - Cliquez **Create repository**.
3. Sur la page du dépôt vide, cliquez le lien **uploading an existing file**.
4. Sur votre ordinateur, ouvrez le dossier **`app`**, sélectionnez **tout son contenu** (les fichiers `index.html`,
   `app.js`, `db.js`, `config.js`, `sw.js`, `manifest.webmanifest` et les dossiers `fonts`, `icons`, `vendor`)
   et glissez-le dans la page GitHub. Attention : glissez le **contenu** du dossier, pas le dossier `app` lui-même.
   Attendez la fin du chargement, puis cliquez **Commit changes**.
5. Remplir `config.js` : dans la liste des fichiers du dépôt, cliquez **config.js**, puis l'icône **crayon**
   (Edit). Remplacez :
   - `https://VOTRE-PROJET.supabase.co` par votre **Project URL** ;
   - `VOTRE-CLE-ANON-PUBLIC` par votre **clé anon**.
   Gardez bien les guillemets. Cliquez **Commit changes…** › **Commit changes**.
6. **Settings** (onglet du dépôt) › **Pages** :
   - *Source* : **Deploy from a branch** ;
   - *Branch* : **main**, dossier **/ (root)** › **Save**.
7. Attendez 1 à 2 minutes et rechargez la page : l'adresse s'affiche, du type
   **`https://pseudo.github.io/budget-foyer/`**. C'est l'adresse de l'appli ; notez-la.

## Étape 5 : réglages de connexion dans Supabase

1. **Authentication** › **URL Configuration** :
   - *Site URL* : `https://pseudo.github.io/budget-foyer/`
   - *Redirect URLs* › **Add URL** : la même adresse. Enregistrez.
2. **Authentication** › **Sign In / Providers** (ou *Providers*) › **Email** : vérifiez qu'il est activé.
3. **Authentication** › **Emails** (ou *Email Templates*). Il faut ajouter **le code à 6 chiffres** dans les e-mails.
   C'est indispensable sur iPhone : le lien s'ouvre dans Safari, alors que l'appli installée sur l'écran
   d'accueil a besoin du code. Pour les modèles **Magic Link** et **Confirm signup**, remplacez le contenu par :

   ```html
   <h2>Budget du foyer</h2>
   <p>Ton code de connexion : <strong style="font-size:22px">{{ .Token }}</strong></p>
   <p>Ou, dans Safari, touche ce lien : <a href="{{ .ConfirmationURL }}">se connecter</a></p>
   ```
   et enregistrez chaque modèle (**Save**).
4. **Envoi des e-mails** : le service d'e-mail intégré de Supabase est limité. Il envoie peu d'e-mails par heure,
   et seulement aux adresses des membres de l'équipe du projet. Pour que Juliette reçoive son code :
   - le plus simple : **Organization settings** (menu de l'organisation) › **Team** › **Invite**, avec
     l'adresse de Juliette. Elle accepte l'invitation reçue par e-mail (elle n'aura rien d'autre à faire
     dans Supabase) ;
   - sinon, si l'e-mail n'arrive toujours pas : **Authentication** › **Emails** › **SMTP Settings** avec un
     service gratuit comme Brevo (300 e-mails/jour), en suivant leur page « SMTP ».
   - Ne redemandez pas un code toutes les 10 secondes : attendez l'e-mail (pensez aux spams).

## Étape 6 : installer sur les iPhone

### Quentin (premier membre)

1. Sur l'iPhone, ouvrez **Safari** (pas Chrome) à l'adresse `https://pseudo.github.io/budget-foyer/`.
2. Touchez **Partager** (carré avec une flèche) › **Sur l'écran d'accueil** › **Ajouter**.
3. Ouvrez l'appli **Budget** depuis l'écran d'accueil.
4. Tapez votre e-mail › **Recevoir le lien de connexion** › ouvrez l'e-mail, recopiez le **code** dans l'appli ›
   **Se connecter**.
5. « Qui es-tu ? » › **Quentin**. (Le tout premier compte crée le foyer. Ensuite, plus personne ne peut en créer.)
6. L'appli propose **Première utilisation** : touchez le bouton de choix de fichier et sélectionnez
   **`budget-donnees.json`**. Pour l'avoir sur l'iPhone : AirDrop depuis le Mac, ou enregistrez-le dans
   iCloud Drive / l'app Fichiers. Touchez ensuite **Importer**.
   (Vous pouvez aussi faire cet import depuis l'ordinateur : ouvrez l'adresse dans un navigateur, connectez-vous
   avec le lien de l'e-mail, et importez le fichier.)
7. Vérifiez l'**Aperçu**, le **Plan** et le **Prévisionnel** : ce sont les mêmes chiffres que dans l'appli précédente.
8. **Plus › Réglages › Membres du foyer** : tapez l'e-mail de Juliette › **Inviter**.

### Juliette

1. Mêmes étapes 1 à 4, avec **son** adresse e-mail (celle invitée par Quentin).
2. Elle rejoint directement le foyer : elle voit les mêmes chiffres, et ses informations sont en rose.
3. Une modification faite sur un téléphone apparaît sur l'autre en une ou deux secondes.

### Dernière sécurité (recommandé, une fois les deux comptes créés)

**Supabase › Authentication › Sign In / Providers** : désactivez **Allow new users to sign up**. Plus aucun
nouveau compte ne pourra être créé. (Même sans ce réglage, un inconnu ne verrait rien : il ne serait pas membre du foyer.)

---

## Importer les relevés

**Plus › Importer des relevés**, puis choisissez un ou plusieurs PDF dans l'app Fichiers (relevés de compte
BoursoBank, relevé de la carte à débit différé, compte joint, Crédit Agricole) ou l'export CSV de Revolut.
Le compte est reconnu par son numéro et le solde vérifié. Doublons, charges fixes et virements internes sont
écartés, et les paiements fractionnés repérés. Un résumé s'affiche, avec **Annuler cet import**.
Les PDF sont lus sur le téléphone et ne sont envoyés nulle part.

Sur iPhone, pour enregistrer un relevé : dans l'app de la banque, ouvrez le PDF › **Partager** ›
**Enregistrer dans Fichiers**.

## Au quotidien

- **Sauvegarde** : de temps en temps, **Plus › Réglages › Exporter une sauvegarde** et rangez le fichier dans
  iCloud Drive. Il se réimporte au même endroit.
- **Hors ligne** : l'appli s'ouvre et affiche les derniers chiffres ; les modifications attendent le retour du réseau.
- **Pause Supabase** : un projet gratuit inutilisé pendant 7 jours est mis en pause. Si l'appli n'affiche plus
  rien après une longue absence : supabase.com › le projet › **Restore project**. Les données ne sont pas perdues.
- **Mettre à jour l'appli** : remplacez les fichiers sur GitHub (Add file › Upload files), puis, dans
  `sw.js`, changez le numéro de `VERSION` (par ex. `bf-1.0.1`). Sur l'iPhone : **Réglages › Recharger l'appli**.
  Ne remplacez pas `config.js` par celui du dossier (il est vide) : gardez le vôtre.

## En cas de souci

| Message | Que faire |
|---|---|
| « L'appli n'est pas encore reliée à Supabase » | `config.js` n'est pas rempli (étape 4.5), ou la publication n'est pas finie : attendez 2 minutes. |
| « Cette adresse n'est pas invitée dans le foyer » | Quentin invite cette adresse exacte dans Réglages, puis on se reconnecte. |
| L'e-mail n'arrive pas | Spams ; étape 5.4 (équipe Supabase ou SMTP) ; attendre quelques minutes entre deux demandes. |
| « Code incorrect ou expiré » | Utiliser le code du **dernier** e-mail reçu, dans l'heure. |
| Le lien de l'e-mail ouvre Safari et pas l'appli | Normal sur iPhone : utilisez le **code** dans l'appli installée. |

## Banques en direct (facultatif, Enable Banking)

Lecture seule des comptes BoursoBank et Revolut, sans exporter de relevé. La clé privée Enable Banking reste dans les secrets de Supabase, jamais dans l'appli.

1. **Enable Banking** : créer une application en Production, adresse de retour `https://tickenwick.github.io/budget-foyer/`, garder le fichier `.pem` (ne jamais le partager), puis « Activate by linking accounts ».
2. **Supabase › SQL Editor** : coller le contenu de `supabase/banque.sql`, puis Run.
3. **Supabase › Edge Functions › Secrets** : ajouter `EB_APP_ID` (identifiant de l'application) et `EB_PRIVATE_KEY` (tout le contenu du fichier `.pem`, lignes BEGIN et END comprises).
4. **Supabase › Edge Functions › Deploy a new function › Via Editor** : nom `bank`, coller le contenu de `supabase/functions/bank/index.ts`, Deploy. Dans les réglages de la fonction, désactiver « Verify JWT » (la fonction vérifie elle-même la connexion et l'appartenance au foyer).
5. Dans l'appli : Plus › Importer › Banques en direct › Relier une banque.

L'accord avec chaque banque dure 90 à 180 jours ; l'appli prévient 14 jours avant l'échéance.

## Double vérification (code à 6 chiffres)

Depuis la version 1.0.12, l'appli demande la mise en place d'un code à 6 chiffres (app Mots de passe de l'iPhone) après le mot de passe.

1. Chacun met le code en place dans l'appli (écran « Sécurise ton compte »).
2. **Ensuite seulement**, dans Supabase › SQL Editor, coller `supabase/double-verification.sql` puis Run : la base refuse alors toute lecture ou modification sans le code, même avec le bon mot de passe.

**Téléphone perdu** : les codes de l'app Mots de passe sont synchronisés par le trousseau iCloud sur un nouvel iPhone. Si besoin, dans Supabase › SQL Editor :
`delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'adresse@exemple.fr');`
puis se reconnecter : l'appli propose une nouvelle mise en place.

## Comptes perso privés

Chacun voit le commun (comptes joints, charges et dépenses communes, objectifs communs) et seulement ses propres données perso : revenus, comptes perso, charges perso, dépenses perso et banques reliées. C'est Supabase qui l'impose (règles RLS), pas seulement l'affichage.

Mise en place, une seule fois :
1. Supabase › SQL Editor › New query : colle tout `supabase/vie-privee.sql`, puis **Run**. Le script range les données existantes (chaque mois est séparé en une fiche commune et une fiche par personne). On peut le relancer sans risque.
2. Juste après, recharge l'appli sur **les deux iPhone** (ferme-la complètement et rouvre-la, jusqu'à voir la version 1.0.14 dans Réglages). Une ancienne version ne peut plus enregistrer après le script.
3. Supabase › Edge Functions › `bank` : remplace le code par celui de `supabase/functions/bank/index.ts`, puis **Deploy**.

Bon à savoir :
- Mettre une charge, une dépense ou un objectif au nom de l'autre la lui confie : elle disparaît de ton côté.
- Une charge commune prélevée sur un compte perso de l'autre apparaît dans le plan sous « Compte de … », sans son solde.
- Chacun relie ses propres banques ; l'autre ne voit pas ces comptes.

## Retour de la banque dans Safari

Sur iPhone, après l'accord donné à la banque, le retour s'ouvre parfois dans Safari au lieu de l'appli. La page Safari dépose alors la réponse dans Supabase et affiche « C'est presque fini » : il suffit de revenir dans l'appli, la liaison s'y termine toute seule.

Mise en place, une seule fois : Supabase › SQL Editor › New query, colle tout `supabase/banque-retour.sql`, puis **Run**.

## Mises à jour

L'appli vérifie à chaque ouverture (et à chaque retour dedans) s'il existe une nouvelle version : si oui, elle se recharge toute seule quelques secondes après, sauf si tu es en train de saisir quelque chose (elle attend alors le prochain retour dans l'appli).
