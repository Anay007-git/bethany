import { SEGMENTS, findDuplicate, makeLead, normalisePhone, safeUrl } from '../../src/services/leadService.js';

/**
 * The agent proposes leads; this decides. Nothing is taken on the agent's word:
 * the page must have been read in this hunt, and the quote, name, phone and
 * email must really be on it.
 */
const MAX_POST_AGE_DAYS = 60;
const DAY = 86400000;
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const PHONE = /\+?\d[\d\s().-]{5,}\d/g;

const clean = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const words = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** One spelling per page: no protocol, www, fragment or trailing slash. */
export const pageKey = (value) => {
    const url = safeUrl(value);
    if (!url) return '';
    const { host, pathname, search } = new URL(url);
    return `${host.replace(/^www\./, '')}${pathname.replace(/\/+$/, '')}${search}`;
};
const hostOf = (value) => pageKey(value).split(/[/?]/)[0];

/** Phone numbers and emails anywhere on a page, footers included. */
export const contactsIn = (text) => [...new Set([
    ...(text.match(EMAIL) || []),
    ...(text.match(PHONE) || []).map((p) => p.trim()).filter((p) => /^\d{10,13}$/.test(normalisePhone(p))),
])].slice(0, 8);

const hasPhone = (text, phone) => {
    const digits = normalisePhone(phone).slice(-10);
    return digits.length >= 8 && (text.match(PHONE) || []).some((run) => run.replace(/\D/g, '').includes(digits));
};
const hasEmail = (text, email) => (text.match(EMAIL) || []).some((found) => found.toLowerCase() === email.toLowerCase());
const hasName = (text, name) => {
    const page = ` ${words(text)} `;
    const parts = words(name).split(' ').filter((w) => w.length > 2);
    return parts.length > 0 && parts.filter((w) => page.includes(` ${w} `)).length >= Math.ceil(parts.length * 0.6);
};

/** pages maps pageKey to page text. Returns { lead } when everything checks out, otherwise { error } in words the agent can act on. */
export function checkLead(input, pages, existing, now = Date.now()) {
    const traveller = input?.segment === 'guest';
    const name = clean(input?.name, 120);
    const why = clean(input?.why, 400);
    const quote = clean(input?.quote, 300);
    if (!name || !why) return { error: 'name and why are both needed.' };
    if (!traveller && !SEGMENTS.some((s) => s.id === input?.segment)) return { error: 'segment is not one of the listed values.' };

    const sourceUrl = safeUrl(input.source_url);
    const page = pages.get(pageKey(sourceUrl));
    if (!page) return { error: 'You have not opened source_url in this hunt. Open it, then base the lead on what it says.' };
    if (words(quote).length < 12 || !words(page).includes(words(quote))) return { error: 'The quote is not on that page. Copy it word for word.' };

    const evidence = { url: sourceUrl, quote, checkedAt: new Date(now).toISOString() };
    const base = { name, notes: why, city: clean(input.city, 80), segment: input.segment, source: 'agent', evidence };
    let lead;

    if (traveller) {
        const posted = /^\d{4}-\d{2}-\d{2}$/.test(input.posted_on || '') ? Date.parse(input.posted_on) : NaN;
        if (Number.isNaN(posted)) return { error: 'posted_on must be the date of the post, as YYYY-MM-DD. Skip the post if it shows no date.' };
        if (posted > now + DAY || now - posted > MAX_POST_AGE_DAYS * DAY) return { error: `The post is not from the last ${MAX_POST_AGE_DAYS} days, so the trip is probably over.` };
        // Private people: keep only the public post to reply to, never personal contact details.
        lead = makeLead({ ...base, website: sourceUrl, sourceRef: sourceUrl, evidence: { ...evidence, postedOn: input.posted_on } });
    } else {
        const contactUrl = safeUrl(input.contact_url) || sourceUrl;
        const contactPage = pages.get(pageKey(contactUrl));
        if (!contactPage) return { error: 'You have not opened contact_url in this hunt. Open the page that shows the contact details.' };
        if (!hasName(`${page}\n${contactPage}`, name)) return { error: 'That business name is not on the page.' };
        const phone = clean(input.phone, 40);
        const email = clean(input.email, 120);
        if (!phone && !email) return { error: 'A phone number or email is needed. Look for a contact page, or skip this one.' };
        if (phone && !hasPhone(contactPage, phone)) return { error: 'That phone number is not on contact_url. Use the one shown there, or leave it out.' };
        if (email && !hasEmail(contactPage, email)) return { error: 'That email is not on contact_url. Use the one shown there, or leave it out.' };
        const website = safeUrl(input.website);
        lead = makeLead({ ...base, phone, email, website, evidence: { ...evidence, contactUrl, ownSite: Boolean(website) && hostOf(website) === hostOf(contactUrl) } });
    }
    if (findDuplicate(existing, lead)) return { error: 'Already in the lead list. Move on to someone new.' };
    return { lead };
}
