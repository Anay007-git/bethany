# Lead Hunter setup

The AI agent in **Admin > Lead Hunter** searches the web, reads the pages it finds and saves leads it can back up. It uses two free services: Google Gemini (the AI) and Tavily (web search). Do these steps once.

1. **Database.** In the Supabase SQL editor, run `supabase_lead_hunter.sql`. Admin sign-in must already be set up (`ADMIN_LOGIN_SETUP.md`).
2. **Gemini key.** At https://aistudio.google.com/apikey, sign in with a Google account and create a key in a **new project**. **Do not turn on billing for that project.** That is what keeps it free: with billing on, Google charges for use.
3. **Tavily key.** At https://app.tavily.com, sign up for the free Researcher plan (no card needed) and copy the key.
4. **Vercel.** Under Settings > Environment Variables, add `GEMINI_API_KEY` and `TAVILY_API_KEY`. Never give them a `VITE_` prefix, which would publish them. Redeploy.
5. **Try it.** Start a hunt for 5 leads and open the proof link on each one.

## Free limits

- **Tavily:** 1,000 credits a month. One hunt uses at most about 21, so roughly 45 full hunts a month.
- **Gemini:** a daily allowance that Google sets and can change. Your current figure is in AI Studio. When a model is busy or used up, the agent moves to another of Google's free models. At busy times Google can refuse them all; the hunt then says so, with Google's own message.
- When an allowance runs out the hunt ends and says so. Leads already saved are kept. Nothing is charged.
- At most 10 hunts can start in 24 hours.

## How leads are checked

The server, not the AI, makes the final decision (`api/_lib/checkLead.js`):

- The page must have been read during the hunt, and the quote must be on it word for word.
- A business's name, phone number and email must appear on its page.
- A traveller's post must be dated within 60 days, going by the date the agent read. Only the public post is kept, never a private phone number or email.
- Anyone already listed is skipped, including people marked "Do not contact".

This proves the details are published, not that the business will reply or is reputable.

## Privacy

- Google may use what is sent to the free Gemini service to improve its products. The agent sends it the brief you type, public web pages, and the names of businesses already found by the agent or OpenStreetMap. It never sends guest or booking data, so do not type guest details into the brief.
- The agent cannot send messages. You send every one yourself.

## Limits

- Facebook groups, Instagram and LinkedIn mostly need a login, so the agent cannot read them. Use the Social tab for those.
- A hunt moves on while the Lead Hunter page is open. If you close it, it pauses and carries on when you come back.
- It runs only on the deployed website, not under `npm run dev`.
