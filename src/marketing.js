// Marketing bundle: one demo book + its reels and Facebook posts, approved in two stages on /studio.
// Stage 1 approves the book only. Stage 2 approves the reels, posts and the 08:00 / 19:30 Europe/Warsaw slots,
// writing pending items to R2 social/queue.json. Scheduled crons ('0 7 * * *', '30 18 * * *') publish due items
// (IG reels in two ticks: create container, then publish; FB photo posts via /{page_id}/photos), and '30 21 * * *'
// records best-effort IG Reel insights into R2 social/learnings.json.
// Safety: NOTHING posts unless bundle.stage2.approvedAt exists AND env.POSTING_ENABLED === "on" (default off, so deploying is safe).
import { getJson, putJson } from "./store.js";
import {
  createInstagramContainer,
  publishInstagramContainer,
  postFacebookPhoto,
  getInstagramReelInsights,
} from "./social.js";

const json = (d, s = 200) => Response.json(d, { status: s, headers: { "Cache-Control": "no-store" } });
const CURRENT = "social/current.json";
const QUEUE = "social/queue.json";
const LEARNINGS = "social/learnings.json";
const SAMPLE = "social/sample.json";
const MAX_UPLOAD_BYTES = 60 * 1024 * 1024;

function warsawNow(ts = Date.now()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Warsaw",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(ts)).map((p) => [p.type, p.value])
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}
const today = (ts = Date.now()) => warsawNow(ts).date;

function addDays(ymd, offset) {
  const m = String(ymd || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const [y0, mo0, d0] = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : today().split("-").map(Number);
  const d = new Date(Date.UTC(y0, mo0 - 1, d0 + offset));
  const y = String(d.getUTCFullYear()).padStart(4, "0");
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const da = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${da}`;
}

// Fictional child; the book draws her, so no real face is ever used.
export const DEMO_ORDER = {
  childName: "Mila", age: 5, pronoun: "she", worry: "dark", favourites: ["stars", "her cat"],
  dedication: "For Mila, who is braver than she thinks.", skin: "medium", hairColour: "dark brown", hairStyle: "curly",
  glasses: false, market: "EU", consent: true,
};

// Scripts and captions (humanized by hand). Pages are 0-based page pictures from the demo book.
const plan = (site) => {
  const base = String(site || "https://brave-buddies.anveshkotturi.workers.dev").replace(/\/+$/, "");
  const utm = (slot, hook) =>
    `${base}/?utm_source=facebook&utm_medium=organic&utm_campaign=daily&utm_content=${slot === "08:00" ? "am" : "pm"}-${hook.replace(/\s+/g, "-")}`;
  const reels = [
    {
      slot: "08:00",
      hook: "mystery",
      pages: [0, 3, 6, 11],
      lines: [
        "Every night Mila asked us to leave the light on.",
        "Then a little fox with a lantern turned up in her story.",
        "The book has her name, her worry, and a girl drawn to look like her.",
        "By the last page the dark felt different.",
      ],
      end: "Make one for your child. Link in bio.",
      caption: "Mila is five and the dark scared her. So we made her a bedtime book where the Brave Buddies help. Every book is written for one child. Link in bio. #bedtimestory #toddlermom #personalisedbook",
    },
    {
      slot: "19:30",
      hook: "parent pain",
      pages: [2, 5, 8, 10],
      lines: [
        "Is bedtime a fight about the dark in your house too?",
        "We wrote Mila a story where the dark is full of friends.",
        "An owl who knows every star. A moth that glows like a night-light.",
        "Your child's name, look and worry. Ready in about 15 minutes.",
      ],
      end: "Brave Buddies. Link in bio.",
      caption: "Bedtime battles about the dark? Your child gets their own picture book, with their name and the worry they have, ready in about 15 minutes. Link in bio. #bedtime #parenting #kidsbooks",
    },
  ];
  const posts = [
    {
      slot: "08:00",
      page: 1,
      caption: `Mila is five and scared of the dark, so her book brings in the Brave Buddies: Juniper, a little fox with a brass lantern, Otis the owl who knows every star, and Luna, a moth whose wings glow like a night-light. Each book is written for one child, with their name, how they look and the worry they have. The PDF arrives in about 15 minutes. ${utm("08:00", "mystery")}`,
    },
    {
      slot: "19:30",
      page: 7,
      caption: `One page from Mila's book. Is there something that keeps your child up at night? The dark, bad dreams, a new baby on the way, starting school? Tell us, and we'll write a picture book where they are the brave one. 39 zł in Poland, 9.99 EUR in the EU. ${utm("19:30", "parent pain")}`,
    },
  ];
  return {
    reels: reels.map((r) => ({
      ...r,
      end: r.end.replace(/Link in bio/g, "Link in the @dreamtale.store bio"),
      caption: r.caption.replace(/Link in bio/g, `Order in the @dreamtale.store bio or at ${base}`),
    })),
    posts,
  };
};

// Pure 7-day campaign planner: 14 reels + 14 Facebook posts across 7 consecutive dates at 08:00 and 19:30 CET.
// All copy is humanized, uses illustrated characters only (never real children), and highlights single + 2/3/5-book bundles.
export function planWeek(site = "https://brave-buddies.anveshkotturi.workers.dev", startDate = today()) {
  const base = String(site || "https://brave-buddies.anveshkotturi.workers.dev").replace(/\/+$/, "");
  const firstDate = /^\d{4}-\d{2}-\d{2}$/.test(String(startDate || "")) ? String(startDate) : today();
  const utm = (day, slot, hook) =>
    `${base}/?utm_source=facebook&utm_medium=organic&utm_campaign=week&utm_content=d${day}-${slot === "08:00" ? "am" : "pm"}-${hook.replace(/\s+/g, "-")}`;

  const reelSpecs = [
    {
      day: 0, slot: "08:00", hook: "mystery", pages: [0, 3, 6, 11],
      lines: [
        "Every night Mila asked us to leave the hall light on.",
        "Then a small red fox with a brass lantern turned up in her book.",
        "Her name, her curly hair, her cat, and the dark that bothered her.",
        "By page twelve she asked to switch the big light off.",
      ],
      end: "Make one for your child. Link in bio.",
      caption: "Mila is five and hated turning the light off. So we drew her into a 32-page picture book with Juniper the fox. Illustrated characters only, ready in about 15 minutes. 39 zł single book or bundle packs up to 5 books. Link in bio. #bedtimestory #personalisedbook #toddlermom",
    },
    {
      day: 0, slot: "19:30", hook: "parent pain", pages: [2, 5, 8, 10],
      lines: [
        "Is bedtime a 40-minute debate about the dark in your house too?",
        "We tried night-lights, hall doors, and five extra cups of water.",
        "Putting Mila inside her own picture book was the first thing she asked to reread.",
        "Your child's name, look and worry. 39 zł, ready in 15 minutes.",
      ],
      end: "Brave Buddies. Link in bio.",
      caption: "Five cups of water and a wide-open door every evening? A personalised Brave Buddies book puts an illustrated version of your child right beside Otis the owl and Luna the moth. 39 zł in Poland, €9.99 in the EU. Link in bio. #bedtimeroutine #parenting #kidsbooks",
    },
    {
      day: 1, slot: "08:00", hook: "wait-for-it", pages: [1, 4, 7, 11],
      lines: [
        "Watch what happens when a five-year-old hears her own name on page one.",
        "Wait until she spots the cat she loves drawn right next to her.",
        "No real child photos needed, just hand-painted watercolour pages.",
        "Delivered as a print-ready PDF in about 15 minutes.",
      ],
      end: "See Mila's sample pages. Link in bio.",
      caption: "Wait for page three when Mila spots her own curl pattern and her cat in watercolour. No uploading child photos required. Single book 39 zł, or save with a 2-pack (64 zł) or 3-pack (89 zł). Link in bio. #picturebook #bedtime #giftforkids",
    },
    {
      day: 1, slot: "19:30", hook: "question", pages: [0, 4, 9, 11],
      lines: [
        "What is the one thing keeping your child awake this week?",
        "The dark? Bad dreams? A new baby or starting nursery?",
        "Pick from 12 everyday worries and we draw your child as the hero.",
        "Plus a Brave Toolkit at the back with lines parents can actually use.",
      ],
      end: "Tell us your child's worry. Link in bio.",
      caption: "Which bedtime worry are you dealing with right now: the dark, bad dreams, sleeping in their own bed, or starting nursery? Every Brave Buddies book includes a 3-step parent toolkit on the final pages. Link in bio. #gentleparenting #preschooler #bedtime",
    },
    {
      day: 2, slot: "08:00", hook: "gift-bundle", pages: [0, 2, 6, 10],
      lines: [
        "Have two kids who both want their name on the cover?",
        "Our 2-book bundle is 64 zł instead of 78 zł.",
        "Make one tonight and keep the second code for whenever you need it.",
        "Two personalised illustrated books, zero sibling arguments.",
      ],
      end: "Grab the 2-book pack. Link in bio.",
      caption: "Two kids, one bedtime, zero fights over whose story gets read first. The Brave Buddies 2-pack is 64 zł (save 14 zł), and your prepaid code never rushes you. Link in bio. #siblings #kidsgifts #personalisedbooks",
    },
    {
      day: 2, slot: "19:30", hook: "mystery", pages: [3, 5, 7, 10],
      lines: [
        "Why did a shy lilac moth change how Mila felt about shadows?",
        "Luna's wings glow brighter each time Mila tries one small brave step.",
        "Kids copy what they see their own character do on the page.",
        "Read it on a tablet tonight or print it at home.",
      ],
      end: "Meet Luna and Juniper. Link in bio.",
      caption: "Luna is a shy lilac moth whose wings glow like a little night-light. When children see a drawn version of themselves try a small step in the story, bedtime stops feeling like a test. 39 zł single book. Link in bio. #childrensbooks #bedtimestories #parentlife",
    },
    {
      day: 3, slot: "08:00", hook: "parent pain", pages: [1, 3, 8, 11],
      lines: [
        "First it was the dark. Next week it's bad dreams. Then sleeping in their own bed.",
        "One worry rarely lasts the whole year.",
        "Our 3-book bundle is 89 zł, under 30 zł per personalised book.",
        "Use one code today and save the other two for the next big stage.",
      ],
      end: "3-book bundle, 89 zł. Link in bio.",
      caption: "Kids outgrow one worry and pick up the next a month later. The 3-book bundle is 89 zł (save 28 zł), with prepaid codes you can redeem anytime for different worries or cousins. Link in bio. #toddlerlife #parentingtips #kidsbook",
    },
    {
      day: 3, slot: "19:30", hook: "wait-for-it", pages: [0, 5, 9, 10],
      lines: [
        "You fill in six quick details before the kettle boils.",
        "Wait 15 minutes while the story and 12 watercolour spreads are made.",
        "Same illustrated character, same bedroom, page after page.",
        "Download the 32-page square PDF straight to your phone.",
      ],
      end: "Try it tonight. Link in bio.",
      caption: "From six short answers to a finished 32-page illustrated PDF before bedtime starts. No photo uploads, no shipping wait, 39 zł for one book or 64 zł for two. Link in bio. #custombook #bedtimebook #mumlife",
    },
    {
      day: 4, slot: "08:00", hook: "question", pages: [2, 6, 8, 11],
      lines: [
        "Dreading the first week of nursery or a doctor visit?",
        "Stories let kids rehearse a scary day before it happens.",
        "Kiki the rabbit and Mabel the mouse walk right beside your child.",
        "Made for ages 3 to 8, with your dedication printed at the front.",
      ],
      end: "Pick your worry. Link in bio.",
      caption: "Starting nursery, a new baby, or a trip to the dentist? Rehearsing the day inside a personalised picture book helps ages 3 to 8 feel ready. Single book 39 zł, 3-pack 89 zł. Link in bio. #nurserystart #toddlermum #storytime",
    },
    {
      day: 4, slot: "19:30", hook: "gift-bundle", pages: [0, 4, 7, 11],
      lines: [
        "Five birthday parties coming up this season?",
        "Our 5-book family bundle is 129 zł, about 26 zł a book.",
        "Make one for your child and share the spare codes with grandparents or friends.",
        "A last-minute gift that arrives in 15 minutes and actually gets kept.",
      ],
      end: "5-book pack for 129 zł. Link in bio.",
      caption: "Birthday parties, nieces, nephews, and cousins sorted in one checkout. The 5-book bundle is 129 zł (save 66 zł), giving you 5 prepaid personalised book codes you can use or gift anytime. Link in bio. #birthdaygift #kidsgiftideas #familybundle",
    },
    {
      day: 5, slot: "08:00", hook: "mystery", pages: [1, 6, 9, 11],
      lines: [
        "What does Otis the owl teach a child who hears every floorboard creak?",
        "He names every night-time sound until none of them feel strange.",
        "Concrete tricks woven into a calm 12-spread bedtime read.",
        "Ready as a PDF in 15 minutes for 39 zł.",
      ],
      end: "Read Mila's preview. Link in bio.",
      caption: "Otis is the night-watch owl in Willowbrook Hollow who knows every star and every creaky floorboard. Practical bedtime ideas disguised as a cosy picture book for ages 3 to 8. Link in bio. #owl #picturebooks #bedtimehelp",
    },
    {
      day: 5, slot: "19:30", hook: "parent pain", pages: [2, 4, 8, 10],
      lines: [
        "Tired of buying picture books your child forgets after one read?",
        "When they see a character drawn like them solving their real worry, they ask for it every night.",
        "39 zł for one book, 64 zł for two, or 89 zł for three.",
        "No plastic clutter, just a calm 10-minute bedtime habit.",
      ],
      end: "Start your first book. Link in bio.",
      caption: "Skip another noisy toy that ends up under the sofa. Make a 32-page illustrated story starring an illustrated version of your child. Single 39 zł, 2-pack 64 zł, 3-pack 89 zł. Link in bio. #clutterfreegifts #readingwithkids #bedtime",
    },
    {
      day: 6, slot: "08:00", hook: "wait-for-it", pages: [0, 3, 7, 11],
      lines: [
        "Parents ask if they have to upload photos of their child's face.",
        "No. Never. You just pick hair, skin tone, glasses and favourites.",
        "Our illustrator pipeline draws a classic storybook kid from scratch.",
        "Private, safe, and ready in 15 minutes.",
      ],
      end: "See how it works. Link in bio.",
      caption: "Zero child photos uploaded. You pick skin tone, hair colour, hairstyle, glasses, and favourite things, and we draw an illustrated storybook character for your child's 32-page PDF. Link in bio. #childprivacy #personalisedgift #picturebook",
    },
    {
      day: 6, slot: "19:30", hook: "gift-bundle", pages: [0, 5, 8, 11],
      lines: [
        "Sunday night reset before the new week starts.",
        "Pick one bedtime book for 39 zł, or stock up with a 2, 3, or 5-book pack.",
        "64 zł for two, 89 zł for three, 129 zł for five prepaid codes.",
        "Ready on your phone before tonight's story.",
      ],
      end: "Pick your pack. Link in bio.",
      caption: "Ready for calmer weeknights? Choose a single Brave Buddies book (39 zł / €9.99), a 2-pack (64 zł), a 3-pack (89 zł), or the 5-book family pack (129 zł). Print at home or read on any tablet tonight. Link in bio. #sundayreset #bedtimestory #bravebuddies",
    },
  ];

  const postSpecs = [
    {
      day: 0, slot: "08:00", hook: "mystery", page: 1,
      text: (u) => `Mila is five and wanted the landing light left on every single night. Inside her Brave Buddies book, Juniper the fox brings a brass lantern, Otis the owl names the stars, and Luna the moth glows like a little night-light. Every character is illustrated, no real photos needed, and your 32-page PDF is ready in about 15 minutes. Single book 39 zł (€9.99 EU). See Mila's sample pages: ${u}`,
    },
    {
      day: 0, slot: "19:30", hook: "parent pain", page: 7,
      text: (u) => `One spread from Mila's book. If bedtime has turned into negotiations over the dark, bad dreams, or staying in their own bed, a story where your child is the brave hero gives them words they can actually use at 8 pm. 39 zł in Poland, €9.99 in the EU. Start yours here: ${u}`,
    },
    {
      day: 1, slot: "08:00", hook: "wait-for-it", page: 0,
      text: (u) => `This is the cover of Mila's demo book. You pick your child's name, age (3 to 8), hair, skin tone, glasses, favourite things, and a short dedication from you. Fifteen minutes later you download a print-ready 8x8 square PDF. Preview the sample book: ${u}`,
    },
    {
      day: 1, slot: "19:30", hook: "question", page: 4,
      text: (u) => `Quick question for parents of 3 to 8 year olds: which worry is loudest in your house right now? The dark, nightmares, starting nursery, a new baby sibling, thunder, or doctor visits? We have 12 worry storylines, each paired with a parent toolkit at the back of the book. Browse them all: ${u}`,
    },
    {
      day: 2, slot: "08:00", hook: "gift-bundle", page: 6,
      text: (u) => `Two children in the house? Our 2-book bundle is 64 zł (saving 14 zł compared with buying two single books at 39 zł each). Make the first book today and keep your second prepaid code ready for a sibling or a new worry next month. See bundle options: ${u}`,
    },
    {
      day: 2, slot: "19:30", hook: "mystery", page: 9,
      text: (u) => `Luna the moth is shy at first, and her lilac wings glow brighter each time Mila tries one small brave step. We write every Brave Buddies book like a real bedtime story you would read aloud, without preachy lectures. Read sample spreads: ${u}`,
    },
    {
      day: 3, slot: "08:00", hook: "parent pain", page: 2,
      text: (u) => `This month it's the dark; next month it's starting preschool or sleeping in their own bed. Our 3-book bundle is 89 zł (under 30 zł per personalised book), giving you three prepaid codes you can redeem anytime for different worries or different kids. Check the 3-pack: ${u}`,
    },
    {
      day: 3, slot: "19:30", hook: "wait-for-it", page: 5,
      text: (u) => `Ever wondered how fast a personalised picture book can be ready without looking rushed? Answer six simple questions, brew a cup of tea, and in about 15 minutes your 32-page illustrated PDF lands in your inbox. Single book 39 zł, 2-pack 64 zł. Try it tonight: ${u}`,
    },
    {
      day: 4, slot: "08:00", hook: "question", page: 8,
      text: (u) => `Do you have a big transition coming up, like a new baby brother or sister, moving house, or the first day of nursery? Practising the change in a story where an illustrated version of your child leads the way takes the sting out of the first day. Pick a storyline: ${u}`,
    },
    {
      day: 4, slot: "19:30", hook: "gift-bundle", page: 11,
      text: (u) => `Looking for a thoughtful birthday gift you can finish in 15 minutes without shipping delays? Our 5-book family pack is 129 zł (around 26 zł per personalised book, saving 66 zł). Keep a couple for your own kids and pass spare prepaid codes to cousins or friends: ${u}`,
    },
    {
      day: 5, slot: "08:00", hook: "mystery", page: 3,
      text: (u) => `Otis the owl wears tiny round spectacles and knows every night-time sound in Willowbrook Hollow. On this page he helps Mila turn strange bedroom noises into ordinary ones she can name. See the full sample preview: ${u}`,
    },
    {
      day: 5, slot: "19:30", hook: "parent pain", page: 10,
      text: (u) => `By page ten Mila tries the lantern breath on her own. No noisy plastic toys, no screen-time battles, just a calm 10-minute story your child asks to read again. Single book 39 zł, 2-pack 64 zł, 3-pack 89 zł: ${u}`,
    },
    {
      day: 6, slot: "08:00", hook: "wait-for-it", page: 1,
      text: (u) => `A question parents ask us every week: do I need to upload photos of my child? No. We never ask for real child photos. You choose skin tone, hair colour, hairstyle, glasses, and favourite things, and every spread is drawn in hand-painted watercolour style. Look inside Mila's book: ${u}`,
    },
    {
      day: 6, slot: "19:30", hook: "gift-bundle", page: 0,
      text: (u) => `Heading into a new week? Make tonight's bedtime book in 15 minutes. Single book 39 zł (€9.99 EU), 2-book pack 64 zł, 3-book pack 89 zł, or 5-book family pack 129 zł with shareable prepaid codes. Start your child's story: ${u}`,
    },
  ];

  const reels = reelSpecs.map((r) => ({
    date: addDays(firstDate, r.day),
    slot: r.slot,
    hook: r.hook,
    pages: r.pages,
    lines: r.lines,
    end: r.end.replace(/Link in bio/g, "Link in the @dreamtale.store bio"),
    caption: r.caption.replace(/Link in bio/g, `Order in the @dreamtale.store bio or at ${base}`),
  }));

  const posts = postSpecs.map((p) => {
    const date = addDays(firstDate, p.day);
    return {
      date,
      slot: p.slot,
      hook: p.hook,
      page: p.page,
      caption: p.text(utm(p.day + 1, p.slot, p.hook)),
    };
  });

  return { mode: "week", startDate: firstDate, days: 7, reels, posts };
}

async function readQueue(env) {
  const q = await getJson(env, QUEUE);
  if (!q) return { items: [] };
  if (Array.isArray(q)) return { items: q };
  return { ...q, items: Array.isArray(q.items) ? q.items : [] };
}

async function listDemoPages(env, id) {
  if (typeof env.BOOKS.list === "function") {
    const l = await env.BOOKS.list({ prefix: `orders/${id}/p` });
    const nums = [];
    for (const o of l.objects || []) {
      const m = o.key.match(/^orders\/[^/]+\/p(\d+)\.img$/);
      if (m) {
        const n = Number(m[1]);
        if (n >= 0 && n < 12) nums.push(n);
      }
    }
    nums.sort((a, b) => a - b);
    return nums.map((n) => `/demo-page/${id}/${n}`);
  }
  const pages = [];
  for (let i = 0; i < 12; i++) {
    if (await env.BOOKS.head(`orders/${id}/p${i}.img`)) pages.push(`/demo-page/${id}/${i}`);
  }
  return pages;
}

async function bookState(env, id, bundle) {
  if (!id) return null;
  const [stRaw, c] = await Promise.all([
    getJson(env, `orders/${id}/status.json`),
    getJson(env, `orders/${id}/cost.json`),
  ]);
  const st = stRaw || {};
  const done = Boolean(st.pdfKey) && (st.status === "ready" || Boolean(st.review));
  let pages;
  if (done && bundle && bundle.bookId === id && Array.isArray(bundle.cachedPages) && bundle.cachedPages.length > 0) {
    pages = bundle.cachedPages;
  } else {
    pages = await listDemoPages(env, id);
    if (done && bundle && bundle.bookId === id && pages.length > 0) {
      bundle.cachedPages = pages;
      await putJson(env, CURRENT, bundle);
    }
  }
  return {
    id, status: st.status, step: st.step, review: Boolean(st.review), title: st.title || null, error: st.error || null,
    pdfUrl: st.pdfKey ? `/book/${st.pdfKey}` : null, pages, costUsd: c?.usd ?? null,
    done,
  };
}

function buildQueueItems(b, existingItems = []) {
  const prevById = new Map(existingItems.map((x) => [x.id, x]));
  const keepIfSent = (item) => {
    const prev = prevById.get(item.id);
    return prev && prev.status === "sent" ? prev : item;
  };
  const prefix = `${b.date}-${b.bookId.slice(0, 8)}`;
  const reels = (b.reels || []).map((r, i) => keepIfSent({
    id: `${prefix}-reel-${i + 1}`,
    slot: r.slot,
    date: r.date || b.date,
    bookId: b.bookId,
    hook: r.hook || null,
    type: "reel",
    name: String(r.video || "").split("/").pop(),
    caption: r.caption,
    status: "pending",
    result: null,
  }));
  const photos = (b.posts || []).map((p, i) => keepIfSent({
    id: `${prefix}-photo-${i + 1}`,
    slot: p.slot,
    date: p.date || b.date,
    bookId: b.bookId,
    orderId: b.bookId,
    hook: p.hook || null,
    type: "photo",
    page: p.page,
    caption: p.caption,
    status: "pending",
    result: null,
  }));
  return [...reels, ...photos];
}

// Admin routes (the caller has checked x-admin-key). start(id) launches the book workflow.
export async function handleMarketing(p, req, env, url, start) {
  if (p === "/api/admin/marketing") {
    const b = await getJson(env, CURRENT);
    return json({ bundle: b, book: await bookState(env, b?.bookId, b), today: today() });
  }

  if (p === "/api/admin/marketing/demo") {
    const body = await req.json().catch(() => ({}));
    const cur = await getJson(env, CURRENT);
    if (cur && cur.date === today() && !body.force) return json({ error: "Today's demo book already exists." }, 400);
    const id = crypto.randomUUID().replace(/-/g, "");
    const { consent, skin, hairColour, hairStyle, glasses, ...rest } = DEMO_ORDER;
    await putJson(env, `orders/${id}/order.json`, { ...rest, appearance: { skin, hairColour, hairStyle, glasses }, id, amount: 0, test: true, demo: true });
    await putJson(env, `orders/${id}/status.json`, { status: "awaiting_payment" });
    await start(id);
    const site = env.SITE_URL || url.origin;
    const schedule = body.mode === "week" ? planWeek(site, body.startDate || today()) : plan(site);
    const bundle = { date: today(), bookId: id, createdAt: new Date().toISOString(), ...schedule, stage1: null, stage2: null };
    await putJson(env, CURRENT, bundle);
    return json({ ok: true, bundle });
  }

  if (p === "/api/admin/marketing/plan-week") {
    const body = await req.json().catch(() => ({}));
    const b = await getJson(env, CURRENT);
    if (!b) return json({ error: "No bundle yet." }, 400);
    const site = env.SITE_URL || url.origin;
    const week = planWeek(site, body.startDate || today());
    b.mode = week.mode;
    b.startDate = week.startDate;
    b.days = week.days;
    b.reels = week.reels;
    b.posts = week.posts;
    b.stage2 = null;
    await putJson(env, CURRENT, b);
    return json({ ok: true, bundle: b });
  }

  if (p === "/api/admin/marketing/approve") {
    const body = await req.json().catch(() => ({}));
    const b = await getJson(env, CURRENT);
    if (!b) return json({ error: "No bundle yet." }, 400);
    const book = await bookState(env, b.bookId, b);
    if (body.stage === 1) {
      if (!book?.done) return json({ error: "The book is not finished yet." }, 400);
      b.stage1 = { approvedAt: new Date().toISOString() };
    } else if (body.stage === 2) {
      if (!b.stage1) return json({ error: "Approve the book first." }, 400);
      if (b.reels.some((r) => !r.video)) return json({ error: "The reels are not rendered yet." }, 400);
      const approvedAt = new Date().toISOString();
      const prevQueue = await readQueue(env);
      const items = buildQueueItems(b, prevQueue.items);
      await putJson(env, QUEUE, { date: b.date, bookId: b.bookId, items });
      const pages = Array.isArray(book?.pages) ? book.pages : [];
      await putJson(env, SAMPLE, {
        live: true,
        bookId: b.bookId,
        title: book?.title || "Mila's Brave Buddies Book",
        cover: pages[0] || "/demo-page/" + b.bookId + "/0",
        pages: pages.slice(0, 5),
        approvedAt,
      });
      b.stage2 = {
        approvedAt,
        sampleLive: true,
        posting: env.POSTING_ENABLED === "on"
          ? "queued for 08:00 and 19:30 Europe/Warsaw"
          : "queued, but POSTING_ENABLED is off: nothing will be posted",
      };
    } else return json({ error: "stage must be 1 or 2" }, 400);
    await putJson(env, CURRENT, b);
    return json({ ok: true, bundle: b });
  }

  // Laptop renderer uploads finished reels here: POST /api/admin/marketing/upload?reel=0 (body = mp4 bytes)
  if (p === "/api/admin/marketing/upload") {
    const b = await getJson(env, CURRENT);
    const i = Number(url.searchParams.get("reel"));
    if (!b || !b.reels[i]) return json({ error: "unknown reel" }, 400);
    const ct = req.headers.get("content-type") || "";
    if (!/^video\/mp4\b/i.test(ct)) return json({ error: "content-type must be video/mp4" }, 415);
    const clHeader = req.headers.get("content-length");
    if (clHeader !== null && Number(clHeader) > MAX_UPLOAD_BYTES) {
      return json({ error: "video exceeds 60 MB limit" }, 413);
    }
    if (!req.body) return json({ error: "empty video upload" }, 400);
    const chunks = [];
    let total = 0;
    for await (const chunk of req.body) {
      total += chunk.byteLength;
      if (total > MAX_UPLOAD_BYTES) return json({ error: "video exceeds 60 MB limit" }, 413);
      chunks.push(chunk);
    }
    if (!total) return json({ error: "empty video upload" }, 400);
    const buf = new Uint8Array(total);
    let offset = 0;
    for (const ch of chunks) {
      buf.set(ch, offset);
      offset += ch.byteLength;
    }
    const name = `${b.date}-${b.bookId.slice(0, 8)}-reel${i + 1}.mp4`;
    await env.BOOKS.put(`social/media/${name}`, buf, { httpMetadata: { contentType: "video/mp4" } });
    b.reels[i].video = `/social-media/${name}`;
    b.stage2 = null; // a new render needs a fresh approval
    await putJson(env, CURRENT, b);
    return json({ ok: true, video: b.reels[i].video });
  }
  return null;
}

// RFC 9110 single byte-range parser: returns null when no bytes= Range header is present,
// { ok: false } when unsatisfiable (416), or { ok: true, start, end, length }.
export function parseRange(rangeHeader, size) {
  if (!rangeHeader || !/^bytes=/i.test(rangeHeader.trim())) return null;
  const m = rangeHeader.trim().match(/^bytes=(\d*)-(\d*)$/i);
  if (!m || (m[1] === "" && m[2] === "") || size <= 0) return { ok: false };
  let start, end;
  if (m[1] === "") {
    const suffix = Number(m[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) return { ok: false };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    if (!Number.isFinite(start) || start >= size) return { ok: false };
    if (m[2] === "") {
      end = size - 1;
    } else {
      const rawEnd = Number(m[2]);
      if (!Number.isFinite(rawEnd) || rawEnd < start) return { ok: false };
      end = Math.min(rawEnd, size - 1);
    }
  }
  return { ok: true, start, end, length: end - start + 1 };
}

// Public GET/HEAD: rendered reels (/social-media/* and /social/media/*) and demo book pages (/demo-page/*).
export async function serveMarketingMedia(p, req, env) {
  const m = p.match(/^\/social-media\/([A-Za-z0-9-]{8,80}\.mp4)$/)
    || p.match(/^\/social\/media\/([A-Za-z0-9_][A-Za-z0-9_.-]{0,120}\.mp4)$/);
  if (m && !m[1].includes("..")) {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const key = `social/media/${m[1]}`;
    const isHead = req.method === "HEAD";
    const rh = req.headers.get("range");
    const baseHeaders = { "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=3600" };

    if (!rh && !isHead) {
      const o = await env.BOOKS.get(key);
      if (!o) return new Response("Not found", { status: 404 });
      return new Response(o.body, {
        headers: {
          ...baseHeaders,
          "Content-Type": o.httpMetadata?.contentType || "video/mp4",
          "Content-Length": String(o.size),
        },
      });
    }

    const meta = typeof env.BOOKS.head === "function" ? await env.BOOKS.head(key) : await env.BOOKS.get(key);
    if (!meta) return new Response(isHead ? null : "Not found", { status: 404 });
    const size = meta.size;
    const contentType = meta.httpMetadata?.contentType || "video/mp4";
    const parsed = parseRange(rh, size);

    if (!parsed) {
      const h = { ...baseHeaders, "Content-Type": contentType, "Content-Length": String(size) };
      if (isHead) return new Response(null, { headers: h });
      const o = await env.BOOKS.get(key);
      if (!o) return new Response("Not found", { status: 404 });
      return new Response(o.body, { headers: h });
    }

    if (!parsed.ok) {
      return new Response(null, {
        status: 416,
        headers: { ...baseHeaders, "Content-Range": `bytes */${size}` },
      });
    }

    const { start, end, length } = parsed;
    const h = {
      ...baseHeaders,
      "Content-Type": contentType,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(length),
    };
    if (isHead) return new Response(null, { status: 206, headers: h });

    const o = await env.BOOKS.get(key, { range: { offset: start, length } });
    if (!o) return new Response("Not found", { status: 404 });
    const body = o.body instanceof Uint8Array && o.body.byteLength === size && length < size
      ? o.body.subarray(start, end + 1)
      : o.body;
    return new Response(body, { status: 206, headers: h });
  }

  const d = p.match(/^\/demo-page\/([a-f0-9]{32})\/(\d{1,2})$/);
  if (d) {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const isHead = req.method === "HEAD";
    const o = await getJson(env, `orders/${d[1]}/order.json`);
    if (!o?.demo) return new Response(isHead ? null : "Not found", { status: 404 });
    const key = `orders/${d[1]}/p${d[2]}.img`;
    if (isHead && typeof env.BOOKS.head === "function") {
      const head = await env.BOOKS.head(key);
      if (!head) return new Response(null, { status: 404 });
      if (head.httpMetadata?.contentType) {
        return new Response(null, {
          headers: {
            "Content-Type": head.httpMetadata.contentType,
            "Content-Length": String(head.size),
            "Cache-Control": "public, max-age=3600",
          },
        });
      }
    }
    const img = await env.BOOKS.get(key);
    if (!img) return new Response(isHead ? null : "Not found", { status: 404 });
    const storedType = img.httpMetadata?.contentType;
    if (storedType) {
      const h = { "Content-Type": storedType, "Cache-Control": "public, max-age=3600" };
      if (img.size != null) h["Content-Length"] = String(img.size);
      return new Response(isHead ? null : img.body, { headers: h });
    }
    const bytes = new Uint8Array(await img.arrayBuffer());
    const type = bytes[0] === 0x89 ? "image/png" : bytes[0] === 0x52 ? "image/webp" : "image/jpeg";
    return new Response(isHead ? null : bytes, {
      headers: {
        "Content-Type": type,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=3600",
      },
    });
  }
  return null;
}

// Cron handler:
// - '0 7 * * *' and '30 18 * * *': post due pending queue items for today in Europe/Warsaw local time,
//   ONLY when bundle.stage2.approvedAt exists AND env.POSTING_ENABLED === 'on'.
// - '30 21 * * *': best-effort IG Reel insights into R2 social/learnings.json (errors recorded, never thrown).
// - Any other cron: no-op.
export async function handleScheduled(event, env) {
  const cron = event?.cron || "";
  const now = event?.scheduledTime ? new Date(event.scheduledTime).getTime() : Date.now();

  if (cron === "0 7 * * *" || cron === "30 18 * * *") {
    if (env.POSTING_ENABLED !== "on") return;
    const b = await getJson(env, CURRENT);
    if (!b?.stage2?.approvedAt) return;
    const { date: localDate, time: localTime } = warsawNow(now);
    const q = await readQueue(env);
    if (!q.items.length) return;
    const siteUrl = env.SITE_URL || "https://brave-buddies.anveshkotturi.workers.dev";
    let changed = false;

    for (const item of q.items) {
      if (item.status !== "pending") continue; // never retry a sent or failed item
      if (!item.date || item.date > localDate) continue;
      if (item.bookId && item.bookId !== b.bookId) continue;
      if (!item.slot || (item.date === localDate && localTime < item.slot)) continue;

      try {
        if (item.type === "reel") {
          if (!item.container) {
            const c = await createInstagramContainer(env, siteUrl, { name: item.name, caption: item.caption });
            item.container = c.container;
            item.createdAt = new Date(now).toISOString();
            item.result = { container: c.container, createdAt: item.createdAt };
            changed = true;
          } else {
            const r = await publishInstagramContainer(env, item.container);
            if (r.published) {
              item.status = "sent";
              item.sentAt = new Date(now).toISOString();
              item.result = r;
            } else if (item.createdAt && now - Date.parse(item.createdAt) > 23 * 3600 * 1000) {
              item.status = "failed";
              item.error = "instagram container timed out before FINISHED";
              item.result = { ...r, error: item.error };
            } else {
              item.result = r;
            }
            changed = true;
          }
        } else if (item.type === "photo") {
          const r = await postFacebookPhoto(env, siteUrl, {
            page: item.page,
            orderId: item.orderId || b.bookId,
            caption: item.caption,
          });
          item.status = "sent";
          item.sentAt = new Date(now).toISOString();
          item.result = r;
          changed = true;
        } else {
          throw new Error("unknown queue item type: " + item.type);
        }
      } catch (e) {
        const err = String(e?.message || e);
        item.status = "failed";
        item.error = err;
        item.result = { error: err };
        changed = true;
      }
    }

    if (changed) {
      await putJson(env, QUEUE, { date: q.date || b.date, bookId: q.bookId || b.bookId, items: q.items });
    }
    return;
  }

  if (cron === "30 21 * * *") {
    const fetchedAt = new Date(now).toISOString();
    try {
      const q = await readQueue(env);
      const prev = (await getJson(env, LEARNINGS)) || { reels: [] };
      const byId = new Map((Array.isArray(prev.reels) ? prev.reels : []).map((r) => [r.id, r]));
      const sentReels = q.items.filter((x) => x.type === "reel" && x.status === "sent");

      for (const item of sentReels) {
        const mediaId = item.result?.media_id || item.result?.id || null;
        if (!mediaId) {
          byId.set(item.id, {
            id: item.id,
            date: item.date,
            slot: item.slot,
            hook: item.hook || null,
            name: item.name,
            error: "missing media_id on sent reel",
            fetchedAt,
          });
          continue;
        }
        try {
          const metrics = await getInstagramReelInsights(env, mediaId);
          byId.set(item.id, {
            id: item.id,
            mediaId,
            date: item.date,
            slot: item.slot,
            hook: item.hook || null,
            name: item.name,
            metrics,
            error: null,
            fetchedAt,
          });
        } catch (err) {
          const prevEntry = byId.get(item.id);
          byId.set(item.id, {
            ...(prevEntry?.metrics ? { metrics: prevEntry.metrics } : {}),
            id: item.id,
            mediaId,
            date: item.date,
            slot: item.slot,
            hook: item.hook || null,
            name: item.name,
            error: String(err?.message || err),
            fetchedAt,
          });
        }
      }

      await putJson(env, LEARNINGS, {
        reels: [...byId.values()].slice(-100),
        lastRunAt: fetchedAt,
        lastError: null,
      });
    } catch (e) {
      try {
        const prev = (await getJson(env, LEARNINGS).catch(() => null)) || { reels: [] };
        await putJson(env, LEARNINGS, {
          ...prev,
          lastRunAt: fetchedAt,
          lastError: String(e?.message || e),
        });
      } catch {}
    }
  }
}
