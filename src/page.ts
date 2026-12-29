// Wraps the data, styles and browser code into one self-contained HTML file.
import { readFileSync } from 'node:fs';
import type { PageData } from './data.ts';

const asset = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

// Nothing on the page may load from, or send to, anywhere but the local app itself
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'";

export function page(data: PageData): string {
  // '<' is escaped so nothing in the vault can close the data <script> early
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const built = new Date(data.generatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  const mode = data.api
    ? '<span class="mode live" title="Served by the local app: ticks and answers are written to the vault">Live</span>'
    : '<span class="mode" title="Static file: read-only. Run the local app to tick and answer">Read-only</span>';
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<title>Second brain</title>
<style>${asset('style.css')}</style>
</head>
<body>
<header>
  <a class="brand" href="#home">Second brain</a>
  <div class="searchbox"><input id="q" type="search" placeholder="Search everything  ( / )" autocomplete="off"></div>
  ${mode}
  <span class="built" title="Generated from the vault">Built ${built}</span>
</header>
<nav>
  <a href="#home" data-tab="home">Home</a>
  <a href="#loops" data-tab="loops">Open loops</a>
  <a href="#decisions" data-tab="decisions">Decisions</a>
  <a href="#calendar" data-tab="calendar">Calendar</a>
  <a href="#projects" data-tab="projects">Projects</a>
  <a href="#people" data-tab="people">People</a>
  <a href="#notes" data-tab="notes">Notes</a>
  <a href="#learnings" data-tab="learnings">Learnings</a>
  <a href="#search=" data-tab="search">Search</a>
</nav>
<main id="main"></main>
<footer>${data.api ? 'Live: ticks and answers are written straight into the vault.' : 'Read-only snapshot. Run the local app to tick and answer.'} Values that look sensitive are hidden on this page only.</footer>
<script id="data" type="application/json">${json}</script>
<script>${asset('client.js')}</script>
</body>
</html>
`;
}
