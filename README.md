# Launchline

**It works for you. When will it work for customers?**

Look up an app and see how long it takes to get an OAuth app ready for real customers, what blocks it, and what to do next. Type an app that is not in the library, and an agent researches it while you watch.

- **Live app:** _add your link_
- **Demo path:** open Gmail and switch between the two jobs, open "What we checked", then type an app you have never used.

## The problem this solves

Creating an OAuth app is usually the easy part. Composio already publishes 100 guides for it. A keyword search of those guides on 25 December 2026 found none that gave an approval wait or a user cap. That is the part that delays a launch: HubSpot stops at 25 installs, Gmail at 100 users, and Slack slows message reading to one request a minute.

So each guide answers four questions: can customers connect today, what stops them later, how long is the wait, and what do I do now?

## Key decisions

1. **Ask first if you need your own app.** Composio's directory lists 159 toolkits with a shared app and 930 without. The fastest approval is the one you can skip.
2. **Grade the job, not the app.** Sending Gmail takes a review of about two weeks. Reading it means more than six weeks and a yearly security assessment. One difficulty score for each app would hide that.
3. **Code decides what is proven, not the model.** A claim is labelled as the provider's word only if the agent opened the page, the quoted words are on it, and every number in the claim is close to them. Difficulty is worked out from the gates in the same way.
4. **Then check the meaning.** Our own LinkedIn draft quoted a real 30-day wait that belonged to a different LinkedIn API. A second model pass now looks for exactly that mistake.
5. **Say who does each step.** Agent, you, or wait. Steps that create a credential are always yours.
6. **Eight checked guides instead of a hundred unchecked ones.** `npm run batch` drafts the rest, and a person should read each one before it goes in the library.

## How the live agent works

1. It finds the official docs with web search and the provider's `llms.txt`.
2. It opens pages, including collapsed sections, and keeps the full text for checking.
3. It reads the provider's public OAuth metadata to see if an agent could register itself. It sends no credentials and registers nothing.
4. It writes the guide in a fixed format.
5. Code checks quotes and numbers, and a second pass checks meaning. Failed claims go back once, to be proved or removed.
6. Anything that still fails stays visible as "Not confirmed".

## Run it

You need Node 20.9 or later and one model key.

```bash
npm install
cp .env.example .env.local   # add GEMINI_API_KEY or ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3000
```

The library works without a key. Only live research needs one. If the server has no key, the page asks visitors for their own and uses it for that run only. The hosted demo is set up that way.

| Command | What it does |
| --- | --- |
| `npm test` | 31 tests, including replays of the mistakes above |
| `npm run verify` | Opens every source again and reports quotes that changed |
| `npm run batch -- 5` | Drafts the next five apps on the list |

**Deploy to Vercel:** import the repo and add the key as an environment variable. Live research can take a few minutes, so the route allows 300 seconds. For short links to live guides, add an Upstash Redis store. Without one, the share link carries the whole guide inside it.

**For agents:** every guide is also Markdown at `/g/slack.md`, and there is an index at `/llms.txt` and JSON at `/api/guides`.

## What was tested and what was not

Tested: public sign-in addresses for all eight providers, the prepared Linear link against Linear's own schema, and the full pipeline with a scripted model. It has not yet been run with a real model provider. On 25 December 2026 each library claim was read next to its source.

Not tested: no accounts were created, no apps registered and no reviews submitted. Button names and form fields come from the docs. The [What we checked](app/evidence/page.tsx) page lists five mistakes found in our drafts, four places where official pages disagree, and everything we could not confirm.

## Limitations

- A matched quote proves that the words are on the page. It does not prove that the page is up to date.
- Hands-on times are estimates.
- Pages behind a login cannot be read. Pages that need JavaScript go through a public reader, r.jina.ai, unless you turn it off.
- Without Redis, usage limits are counted for each server, so set a spending limit on the model key.
- Live guides are not reviewed by a person, and the page says so.

## With more time

Finish one real app registration for each provider with test accounts, run `verify` every night and flag guides whose sources changed, and collect real approval times from developers, because that is the number no provider publishes.
