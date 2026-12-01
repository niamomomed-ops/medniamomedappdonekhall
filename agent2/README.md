# Khallouqi Print Agent

Petit agent local (Windows / Electron) qui expose un serveur HTTP sur
`http://localhost:3210` et reçoit les jobs d'impression envoyés par
l'application Lovable. L'application détecte automatiquement l'agent quand
il tourne et lui donne la priorité sur QZ Tray.

## Endpoints

| Méthode | URL           | Rôle                                                     |
| ------- | ------------- | -------------------------------------------------------- |
| GET     | `/ping`       | Vérifie que l'agent est en vie                           |
| GET     | `/printers`   | Liste les imprimantes Windows installées                 |
| GET     | `/config`     | Renvoie `{ thermalPrinter, a5Printer }`                  |
| POST    | `/config`     | Sauvegarde `{ thermalPrinter, a5Printer }`               |
| POST    | `/print/html` | Rend le HTML en PDF puis l'imprime sur la bonne machine  |

## Pré-requis machine

- Windows 10 / 11
- Google Chrome **ou** Microsoft Edge (utilisé pour rendre le HTML en PDF).
  Edge est déjà installé sur toutes les Windows 10+.

## Développement

```bash
cd agent
npm install
npm run dev
```

Une icône apparaît dans la barre des tâches (system tray) : clic droit →
_Ouvrir le fichier de configuration_ pour éditer `config.json`, ou passez
par la page « Paramètres → Impression » de l'appli qui appelle
`POST /config` directement.

## Build de l'installeur Windows

```bash
cd agent
npm install
npm run build:win        # installeur NSIS + version portable
# ou
npm run build:portable   # juste le .exe portable
```

Les binaires apparaissent dans `agent/dist/`.

## Où sont stockées la config et les logs ?

Sous `%APPDATA%\KhallouqiPrintAgent\` :
- `config.json` — imprimantes sélectionnées
- `logs/agent.log` — journal (ping, impressions, erreurs)

## Comment ça imprime ?

1. L'app POST un `{ kind, html, widthMm, heightMm?, marginMm? }`.
2. L'agent lance Chrome/Edge en headless via `puppeteer-core`, charge le
   HTML, et exporte en PDF aux dimensions demandées. Pour un ticket
   thermique (largeur < 100 mm) la hauteur est calculée à partir du contenu.
3. Le PDF est envoyé à l'imprimante Windows via `pdf-to-printer`
   (SumatraPDF embarqué).

## Auto-démarrage

L'agent s'ajoute automatiquement au démarrage de Windows (via
`app.setLoginItemSettings`). Pour le désactiver, désinstallez-le ou
supprimez la clé dans _Gestionnaire des tâches → Démarrage_.
