# Security

Please report problems privately: on this repository, open **Security → Report a vulnerability**. Don't open a public issue, and don't attach real vault content.

## What counts

- A web page or another device reading or changing the vault through the local app
- A write outside `projects/`, `people/`, `notes/` and `decisions.md`, or any edit other than a tick or an answer
- Vault content running as script in the page

## What the design relies on

- The app binds to `127.0.0.1` and checks the `Host` header, which blocks DNS rebinding.
- Writes need a random key made at start-up and sent in a custom header.
- Vault text is escaped before it's shown, and a content security policy blocks outside connections.

## Known and accepted

- Other programs running as you can read the page, and could take the key from it. They can already read and change your files.
- The `•••` masking works on patterns and will miss some values. A missed pattern is a bug worth an ordinary issue, using a made-up value.
