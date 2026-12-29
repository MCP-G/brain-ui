# Brain UI

**Your Obsidian vault as a dashboard: what you decided and why, what's waiting on you, and who you've gone quiet on.**

It runs on your own machine, straight from your Markdown files. No plugin, no database, no account, and nothing to install beyond Node.

![The home page: open questions with answer boxes, recent changes, urgent to-dos and people gone quiet](docs/home.png)

## Try it in a minute

You need Node 22.18 or newer.

```bash
git clone https://github.com/MCP-G/brain-ui && cd brain-ui
npm run demo
```

Open <http://127.0.0.1:4848>. The demo is a throwaway copy of a made-up vault about a small bakery, so tick and answer whatever you like.

Then point it at your own:

```bash
npm start -- --vault ~/Documents/my-vault
```

## What you get

- **A decisions tree.** One line in `decisions.md` records what you decided and why. Brain UI groups those lines by project, tags the ones that reverse an earlier call, and puts open questions next to the decisions they belong to.
- **Questions you can answer on the page.** Write `- [ ] DECIDE: Oak stairs or painted pine?` in any project, note or person file and it appears under "Waiting on you". Your answer goes back into that file and into the decision log, dated.
- **Next steps from every project in one list**, urgent ones first. Tick one and it's ticked in the vault.
- **Who you've gone quiet on.** Put `keep_in_touch: 30` on someone's card and they turn up when your log says it's been longer.
- **The rest:** open loops with their age, a calendar of what happened and what's due, a project board, a connections map for each card, and search across everything (press `/`).

![The decisions tree, with an open question in amber above the decisions already made](docs/decisions.png)

## Why it's built this way

**Your files stay the source of truth.** There's no database to sync and nothing to export. Delete Brain UI and you've lost nothing.

**It makes two kinds of edit and no others.** It can tick a line, or answer a `DECIDE:` question. Before either, it checks a fingerprint of the exact line, so if you changed the file in Obsidian a moment ago, it refuses and doesn't overwrite you. An answer touches two files, and if either is read-only, neither is changed. All of it is in [`src/writes.ts`](src/writes.ts).

**It has no dependencies.** Node runs the TypeScript as it is, and the page is plain HTML, CSS and JavaScript. There's no lockfile, because there's nothing to lock.

## How your vault should look

```
my-vault/
├── projects/       one file per project
├── people/         one file per person or company
├── notes/          everything else
├── decisions.md    one line per decision
├── CLAUDE.md       groups projects into areas (optional)
├── LEARNINGS.md    tagged lessons (optional)
└── MEMORY.md       facts to keep in view (optional)
```

You need at least one of the three folders. Subfolders and other folders are ignored. Links can be `[[Name]]` or `[[folder/name]]`, and dates can be `2027-03-09` or `09/03/2027` (day first). [docs/vault-format.md](docs/vault-format.md) has every line format, and [`sample-vault/`](sample-vault) is a working example.

The optional files have those names because this layout also suits an AI assistant that reads the same vault. Brain UI itself uses no AI.

## Privacy

- The app listens on `127.0.0.1` only. It refuses requests addressed to any other host name, and it refuses any write that doesn't carry a key made fresh at each start.
- A content security policy stops the page loading from, or sending to, anywhere but the app itself.
- Values on lines that mention passwords, PINs, account numbers, tax references and the like are shown as `•••`. **This is pattern matching and it will miss things.** It's there for someone glancing at your screen, not as a safe place for secrets.
- There's no login. Any program running on your computer can read the page while the app is up, just as it could read your files.

## A read-only snapshot

```bash
npm run build -- --vault ~/Documents/my-vault
```

This writes `dist/brain.html`: one file that opens in any browser and needs no server. It holds the contents of your whole vault, so treat it that way. `dist/` is git-ignored.

## Limits

- It reads one level of `projects/`, `people/` and `notes/`. It isn't a general Obsidian viewer.
- Images, embeds, callouts, Dataview and Canvas aren't rendered.
- Tags must be on one line: `tags: [garden, house]`.
- Developed on macOS. The tests also run on Linux in CI. Windows is untested, and files with Windows line endings won't have their front matter read.

## Development

```bash
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). Not affiliated with Obsidian.
