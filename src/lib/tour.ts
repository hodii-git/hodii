/** Onboarding tour state. Pure functions plus a tiny localStorage wrapper. State is per browser and per signed-in person. */
/** One short tour per kind of page, so the help is about what the person is looking at right now. */
export type TourId = "home" | "listing" | "agency-overview" | "agency-listings" | "agency-space" | "agency-premium" | "agency-enquiries" | "agency-settings";
export type TourState = { status: "new" | "running" | "paused" | "snoozed" | "dismissed" | "done"; step: number; until: number; snoozes: number; /** When this state was last changed on this device (ms); the newer of local and server wins. */ at?: number };
/**
 * One step of a tour. `target` names the part of the page to light up (data-tour="..."); a comma list is tried in order and the first one
 * that is on screen wins, so one step can point at a different thing on a phone than on a computer. `phone` replaces the step's words and
 * target on phone-layout screens (under 900px wide); `only` shows the step on one kind of screen; `optional` drops it when nothing it points at is on screen.
 */
export type TourStep = { target?: string; title: string; text: string; phone?: { target?: string; title?: string; text?: string }; only?: "phone" | "desktop"; optional?: boolean };
/** The same width the app itself switches at: below it the pages use the phone layout (bottom bar, search pill), from it up the computer layout. */
export const PHONE_QUERY = "(max-width: 899px)";
/** The steps as this screen should see them. */
export function stepsFor(id: TourId, phone: boolean): TourStep[] {
  return TOURS[id].filter((s) => !s.only || (s.only === "phone") === phone).map(({ phone: p, only: _o, ...s }) => {
    const v = phone && p ? { ...s, ...p } : s;
    return v as TourStep;
  });
}

export const SNOOZE_DAYS = [1, 1, 3, 7] as const;
const DAY = 86_400_000;
export const fresh = (): TourState => ({ status: "new", step: 0, until: 0, snoozes: 0 });

/** Ask the person about the tour now? Only when it is new, or a snooze has run out. */
export function shouldPrompt(s: TourState, now: number): boolean {
  return s.status === "new" || (s.status === "snoozed" && now >= s.until);
}
export const start = (s: TourState): TourState => ({ ...s, status: "running", step: s.status === "paused" ? s.step : 0 });
export const resume = (s: TourState): TourState => ({ ...s, status: "running" });
export const pause = (s: TourState): TourState => ({ ...s, status: "paused" });
export const finish = (s: TourState): TourState => ({ ...s, status: "done", step: 0 });
export const dismiss = (s: TourState): TourState => ({ ...s, status: "dismissed" });
/** "Remind me later": 1 day, then 1, 3 and 7. After that the person is left alone. */
export function snooze(s: TourState, now: number): TourState {
  const days = SNOOZE_DAYS[s.snoozes];
  if (days === undefined) return dismiss(s);
  return { ...s, status: "snoozed", until: now + days * DAY, snoozes: s.snoozes + 1 };
}
export const next = (s: TourState, total: number): TourState => (s.step + 1 >= total ? finish(s) : { ...s, step: s.step + 1 });
export const back = (s: TourState): TourState => ({ ...s, step: Math.max(0, s.step - 1) });

const key = (id: TourId, who: string) => `hodii.tour.v1.${id}.${who}`;
export function load(id: TourId, who: string): TourState {
  try {
    const raw = localStorage.getItem(key(id, who));
    if (!raw) return fresh();
    const p = JSON.parse(raw) as Partial<TourState>;
    return { ...fresh(), ...p };
  } catch { return fresh(); }
}
export function save(id: TourId, who: string, s: TourState) { try { localStorage.setItem(key(id, who), JSON.stringify(s)); } catch { /* private mode */ } }

export const TOUR_EVENT = "hodii:tour";
/** From the Help page or the "?" button: start this page's tour again whatever was chosen before. */
export function restartTour(id: TourId | "here") { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(TOUR_EVENT, { detail: id })); }

/** Which tour belongs to this address. Nothing on admin, sign-in, forms or payment pages. */
export function tourForPath(path: string, signedIn: boolean): TourId | null {
  if (path === "/") return "home";
  if (/^\/property\/[^/]+$/.test(path)) return "listing";
  const m = /^\/dashboard\/agency\/[^/]+(\/[a-z]+)?$/.exec(path);
  if (m && signedIn) {
    switch (m[1]) {
      case undefined: return "agency-overview";
      case "/listings": return "agency-listings";
      case "/space": return "agency-space";
      case "/premium": return "agency-premium";
      case "/enquiries": return "agency-enquiries";
      case "/settings": return "agency-settings";
      default: return null;
    }
  }
  return null;
}

export const TOUR_TITLES: Record<TourId, string> = {
  home: "Find a place", listing: "What to do on a listing",
  "agency-overview": "Your dashboard at a glance", "agency-listings": "Add and manage listings", "agency-space": "Your free listing space",
  "agency-premium": "Silver and Gold packages", "agency-enquiries": "Handle enquiries", "agency-settings": "Agency details and verification",
};

/**
 * The tours. Several pages are laid out differently on a phone (bottom bar, search sheet) than on a computer (header search, side menu),
 * so a step can carry a `phone` version, a comma list of targets, or be limited with `only` / `optional`. See TourStep.
 */
export const TOURS: Record<TourId, TourStep[]> = {
  home: [
    { target: "search", title: "Say what you want", text: "Type it the way you would say it, for example \"2 bedroom flat in Kilimani under 80k\". We pick out the place, price and bedrooms and turn them into filters you can remove. Misspelt a place? We offer the closest ones.",
      phone: { target: "search-pill", text: "Tap the search bar and type it the way you would say it, for example \"2 bedroom flat in Kilimani under 80k\". We turn the place, price and bedrooms into filters you can remove. Misspelt a place? We offer the closest ones." } },
    { title: "Or just talk", text: "Tap the microphone in the search box, allow it once when your browser asks, and speak. Say \"stop\" or pause for a moment and it stops by itself.",
      phone: { text: "Open the search bar, tap the microphone and speak. Say \"stop\" or pause for a moment and it stops by itself." } },
    { target: "ask-ai", title: "Ask AI, then refine", text: "Ask AI opens a chat. It shows what it understood, what it added, changed or removed, and whether it found a match. Keep talking to adjust the same search (\"make it Nairobi\", \"cheaper\"). Each person gets a number of AI searches a day; signing in gives you more. Normal search is never limited." },
    { target: "filters", title: "Filters", text: "Every filter is here: place, price, bedrooms, property type, features and more. Results change as you choose, so there is no Apply button. Clear all removes every filter, the typed text, any map area and the chat in one tap." },
    { target: "type-pills", title: "Buy, rent or stay", text: "Switch between homes for sale, to rent and short stays. The rest of the page follows." },
    { target: "layout", title: "Pick your layout", text: "Switch between one card per row and a grid. Your choice is remembered.", optional: true },
    { target: "view-pill", title: "Search on the map", text: "Tap Map to search on the map: drop a pin, draw an area or use My location, and the listings follow it. Point at the edge of a shape to resize it, or inside it to move it. Tap List to come back.", optional: true },
    { target: "save-search", title: "Get alerted", text: "Tap Save search, choose instant, daily or weekly, and we tell you in your notifications when new listings match." },
    { target: "compare", title: "Save and compare", text: "On a listing card, the heart saves it and the scales button adds it to Compare (up to four homes). Open Compare from the menu to see them side by side.",
      phone: { text: "On a listing card, the heart saves it and the scales button adds it to Compare (up to four homes). Open Compare in the bar at the bottom to see them side by side." }, optional: true },
    { target: "tab-bar", only: "phone", title: "Your bottom bar", text: "Home, Compare, Saved, Inquiries and Profile are always one tap away." },
    { target: "feedback", title: "Something wrong?", text: "Hodii is still being built. Use this button on any page to report a bug or tell us what to improve." },
  ],
  listing: [
    { target: "save", title: "Save it", text: "Tap the heart to keep this listing and be told if the price drops." },
    { target: "share", title: "Share", text: "Send this listing to family or friends. On a phone it opens your share sheet; on a computer it copies the link." },
    { target: "compare", title: "Compare it", text: "Add this home to your comparison to weigh it against up to three others." },
    { target: "contact", title: "Contact the agent", text: "Send an enquiry here, or tap Show number to call. Never pay anything before you have seen the place in person.",
      phone: { text: "Scroll down to the contact card to send an enquiry or tap Show number to call. Never pay anything before you have seen the place in person." } },
  ],
  "agency-overview": [
    { target: "attention", title: "Needs your attention", text: "This card sits at the top of every dashboard page. Red means urgent, yellow needs doing soon, blue is good to know, green means nothing is waiting. Tap its button to go straight to the fix." },
    { target: "tab-listings", title: "Start with listings", text: "Open Listings to add your first property. It goes live straight away.", phone: { text: "Tap Listings in the bar at the bottom to add your first property. It goes live straight away." } },
    { target: "tab-agency", title: "Apply for verification", text: "Open Agency in the side menu, then the verification section, and add your registration details. You can keep listing while we check; the verified badge appears once approved.",
      phone: { target: "tab-menu", text: "Tap Menu, then Agency, then the verification section, and add your registration details. You can keep listing while we check; the verified badge appears once approved." } },
    { target: "feedback", title: "Need help?", text: "The Dashboard guide in the side menu has step-by-step help, and this button reaches us directly.", phone: { text: "The Dashboard guide in the Menu has step-by-step help, and this button reaches us directly." } },
  ],
  "agency-listings": [
    { target: "add-listing", title: "Add a listing", text: "Tap here. The form has six steps (Basics, Price and place, Details, Photos, Contact and nearby, Visibility) and saves a draft as you go. You need at least one photo, a price and a county. Good photos and an honest price bring the most enquiries." },
    { target: "space-meter", title: "Your free space", text: "This bar shows how many free (Basic) listings you have used. Past the limit, listings are frozen, never deleted. Silver and Gold listings do not count.", optional: true },
    { title: "Keep listings fresh", text: "Listings last 90 days. Renew before they expire, freeze one to make room, or use Promote to make it Silver or Gold and be seen first." },
  ],
  "agency-space": [
    { target: "space-meter", title: "Free space meter", text: "Live and stored Basic listings against your limits.", optional: true },
    { title: "Need more room?", text: "Buy an extra-space pack below, or make a listing Silver or Gold. Frozen listings come back as soon as there is room." },
  ],
  "agency-premium": [
    { title: "Silver and Gold packages", text: "A package puts a number of your listings at Silver or Gold for a set time and keeps them out of your free-space count. Gold costs more and ranks above Silver. Choose the level and how many listings, pay with M-Pesa, then add listings to the package." },
  ],
  "agency-enquiries": [
    { title: "Enquiries", text: "People who message you from a listing appear here. Open one to reply. Leads can be assigned to a teammate. Reply the same day: fast replies win deals." },
  ],
  "agency-settings": [
    { title: "Agency profile", text: "Add your logo, a short story, services and hours. A complete profile gets more enquiries." },
    { title: "Verification", text: "Fill in the verification section and submit it. While it is reviewed you can keep listing; the badge shows once approved." },
  ],
};
