# Meridian

**A smarter way through unfamiliar websites.**

Meridian is an AI web navigation assistant that reads the website you're using, answers questions with sources, and helps you find the right links and controls. It runs as a standalone workspace and as a side panel in Chrome or Edge.

[Open the live workspace](https://mohamednavith.github.io/Meridian-AI-Web-Navigation-Assistant/) · [Download the browser extension](https://mohamednavith.github.io/Meridian-AI-Web-Navigation-Assistant/meridian-extension.zip) · [Browse the extension source](extension/)

## What we built and why

A first-time visitor might know what they need, such as a return deadline or a membership form, without knowing the website's terminology or which menu to open. Meridian lets the visitor describe the task in plain language and uses the website itself to find an answer or the next step.

- **Understand the page.** Meridian identifies headings, navigation regions, links, and labelled controls at runtime. The same code works across different site layouts.
- **Answer with evidence.** Meridian ranks excerpts and links against the question. Answers cite the pages or excerpts that supplied the information, so users can check the details themselves.
- **Help users move forward.** The workspace suggests relevant links. The extension can scroll to and highlight a control or open a link when the user selects it.
- **Keep useful evidence.** Save a cited excerpt with its page link so you can return to it after the tab or conversation is gone.

The Fieldwork Library sample demonstrates the workflow. The page reader and ranking engine use the same logic for other websites.

## Try the live workspace

1. [Open Meridian on GitHub Pages](https://mohamednavith.github.io/Meridian-AI-Web-Navigation-Assistant/).
2. Select **Load sample**.
3. Ask **“Where are the opening hours?”** Meridian follows the library's visiting link, answers from the hours page, and cites it.
4. Ask **“What about Saturday?”** in the same session. Meridian uses the previous topic to look for Saturday hours.
5. To try another site, enter its HTTPS address, choose **Inspect site**, and ask a question.

GitHub Pages runs the workspace in your browser. It can read public HTML when the destination permits cross-origin requests. Use the extension for rendered pages, signed-in websites, and pages that block cross-origin reads. The local workspace can fetch public HTML through the Node server and optionally use a model.

## Install the extension

1. [Download the Meridian extension ZIP](https://mohamednavith.github.io/Meridian-AI-Web-Navigation-Assistant/meridian-extension.zip) and extract it.
2. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
3. Turn on **Developer mode**, then select **Load unpacked**.
4. Select the extracted `extension/` folder containing `manifest.json`.
5. Open a website and click **Meridian** in the browser toolbar. You can find it in the extensions menu and pin it for quick access.
6. Ask a question in the side panel. Choose **Show** to highlight a matching element or **Open** to follow a matching link.

Click the toolbar icon on a different tab or website to grant access there. If you cloned the repository, you can load its [extension folder](extension/) directly. Page search in the extension works without the Node server or an API key.

Try **“How many links?”** to count link elements captured on the current page. On sites that load more content as you scroll, inspect the tab again after the new content appears.

## Save a source for later

Open **Sources** in the workspace or **Page evidence** in the extension, then choose **Save source** beside the excerpt. Open **Saved sources** to reread the excerpt, revisit its page, or remove it. The workspace and extension each keep their saved sources in your browser.

Follow-ups use the previous topic in the current workspace session or active browser tab. The extension keeps that topic as you navigate within the same website. A different tab or website starts fresh.

## Run the full workspace locally

Requires Node.js 20.19 or later and npm.

```sh
git clone https://github.com/MohamedNavith/Meridian-AI-Web-Navigation-Assistant.git
cd Meridian-AI-Web-Navigation-Assistant
npm ci
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). The server reads fresh public HTML for each question and can retrieve up to two relevant pages on the same website.

### Enable optional AI synthesis

1. Create a `.env` file using [`.env.example`](.env.example) as a template.
2. Set `AI_API_KEY`. Set `AI_ENDPOINT` and `AI_MODEL` if you're using another Chat Completions-compatible provider or model.
3. Restart `npm start`. The standalone workspace uses AI synthesis when configured.
4. To enable it in the extension, keep the local server on port `4173` and turn on **Use the local AI server** under **AI settings**.

By default, the extension searches captured page content inside the browser. When AI mode is enabled, the extension sends the question, follow-up context, and snapshot to the local server. The server forwards the question and relevant excerpts to the configured provider. Keep `.env` on your machine.

## How the parts fit together

| Component | What it does |
| --- | --- |
| [Shared ranking engine](extension/engine.js) | Matches the question against page text, headings, and available actions. |
| [HTML reader](snapshot.mjs) | Extracts structure from public HTML for the local and hosted workspaces. |
| [Browser extension](extension/) | Reads the rendered main document and ties suggestions to real elements in the active tab. |
| [Node server](server.mjs) | Fetches public pages and connects to an optional model while keeping the API key server-side. |
| [Pages build](scripts/build-pages.mjs) | Builds the browser-only workspace and packages the unpacked extension as a downloadable ZIP. |

The extension reads the current main document. Content inside iframes or shadow roots and restricted browser pages are outside its current scope. Form controls can be highlighted for manual use.

## Test and build

```sh
npm test
npm run build:pages
```

The Pages build writes the static site and extension ZIP into `_site/`. The [deployment workflow](.github/workflows/pages.yml) tests, builds, and publishes them on pushes to `main`.
