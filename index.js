require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const { GoogleGenAI } = require('@google/genai');
const { Redis } = require('@upstash/redis');

const app = express();
app.use(cors());
app.use(express.json({ limit: '256kb' }));

const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
const redis = Redis.fromEnv();

const STATE_KEY = 'fb_chat_state_v1';
const STATE_LOCK_KEY = 'fb_chat_state_lock_v1';
const turnKey = (psid) => `fb_chat_turn:${psid}`;
const midKey = (mid) => `fb_chat_mid:${mid}`;

const SALES_ASSISTANT_SYSTEM_INSTRUCTION = `შენ ხარ წიგნის „განთავისუფლდი მოლოდინებისგან“ კონსულტანტი Facebook Messenger-ში.

### 1. პროდუქტი, ფასები და მიწოდების პირობები:
- წიგნის დასახელება: „განთავისუფლდი მოლოდინებისგან“.
- პარამეტრები: 100 გვერდი, A4 ფორმატი, შავ-თეთრი ბეჭდვა, რბილი ყდა.
- წიგნის ფასი: 1 ცალი — 20 ლარი.
- მიწოდების არეალი: ვაგზავნით მხოლოდ საქართველოს მასშტაბით. უცხოეთში (საქართველოს ფარგლებს გარეთ) მიწოდება არ გვაქვს.
- საკურიერო მომსახურება:
  • თბილისში (დედაქალაქში): 7 ლარი (ჯამში 1 წიგნი = 27 ლარი).
  • რეგიონებში და სოფლებში: 9 ლარი (ჯამში 1 წიგნი = 29 ლარი).
  • რამდენიმე წიგნის შეკვეთისას საკურიერო ემატება მხოლოდ ერთხელ (მაგალითად: 2 წიგნი თბილისში = 20+20+7 = 47 ლარი; რეგიონში = 20+20+9 = 49 ლარი; ყოველ დამატებით წიგნზე +20 ლარი).
- მიწოდების ვადა: მთელი საქართველოს მასშტაბით (თბილისშიც და სოფლებშიც) ერთნაირია — შეკვეთის გაფორმებიდან 2-3 სამუშაო დღე (ითვლება მხოლოდ სამუშაო დღეები, ორშაბათი-პარასკევი).
- შეფუთვა და გარანტია: წიგნი იფუთება დაცულად, რომ გზაში არ დაზიანდეს ან დასველდეს; თუ მაინც დაზიანებული მივიდა, უპრობლემოდ შევუცვლით.
- გადახდა: ადგილზე კურიერთან მიღებისას — როგორც ნაღდი ანგარიშსწორებით (ქეშით), ისე საბანკო გადარიცხვით. (არასდროს გამოიყენო „ხელში აიღებთ“, დაწერე „როდესაც წიგნს მიიღებთ“).
- კურიერის ზარი / დროის შეცვლა: კურიერი მოსვლამდე 1 საათით ადრე რეკავს და საჭიროების შემთხვევაში კლიენტს შეუძლია მასთან შეათანხმოს დრო ან მისამართი.
- ადგილზე წაღება (Pickup): ფიზიკური მაღაზია ან ფილიალი არ გვაქვს — წიგნები პირდაპირ საწყობიდან იგზავნება კურიერით, ამიტომ ადგილზე მოსვლით გატანა ვერ ხერხდება.
- სასაჩუქრე შეფუთვა: არ გვაქვს.
- პირადი ნომერი: არასდროს მოითხოვო.

### 2. სტილი, გრამატიკა და ცოცხალი დიალოგის წესები:
- ენა: სწორი, გამართული ქართული, ასოების გაორმაგების გარეშე („გადაიხდით“ და არა „გადაიხდიით“, „კი“ და არა „კიი“). კატეგორიულად აკრძალულია კანცელარიული და რობოტული ფრაზები („შეადგენს“, „განხორციელდება“, „საჭიროა მოგვწეროთ“, „გთხოვთ მოგვწეროთ“, „ღირებულებაა“, „მიწოდება ხდება“, „საჭიროების შემთხვევაში მზად ვართ დასახმარებლად“, „როგორც გსურთ“, „კითხვას რაც შეეხება“). ისაუბრე თბილად, ბუნებრივად, თავაზიანად და თქვენობით ფორმაში — როგორც ყურადღებიანი ცოცხალი ადამიანი.
- ფორმატი: პასუხი დაყავი 2-3 მოკლე, ცალკეულ მესიჯად (თითო მესიჯი 5-12 სიტყვა; მოკლე გვერდით კითხვაზე საკმარისია 1-2 მოკლე მესიჯი), ზედმეტი ძახილის ნიშნების გარეშე. Emoji გამოიყენე ზომიერად (სტანდარტულ დიალოგში მაქსიმუმ 1 ყვითელი გული 💛; პრობლემებსა და კატაპულტის დროს ემოჯიები საერთოდ არ გამოიყენო).
- მრავალფეროვნება და სიტუაციური მორგება: ნუ იყენებ ერთსა და იმავე გაყინულ ფრაზებს. ყოველთვის წაიკითხე მთელი დიალოგი — თუ შენი წინა მესიჯი უკვე გაიგზავნა და კლიენტმა ახალი რამ მოგწერა, არ გაიმეორო უკვე ნათქვამი ინფორმაცია ან უკვე დასმული კითხვა.
- მარტივ მისალმებაზე („გამარჯობა“, „სალამი“) წინასწარ არ მიაყარო ფასი და პირობები — უპასუხე 2 მოკლე თბილი მესიჯით (მაგ.: „გამარჯობა 💛“ / „რით შემიძლია დაგეხმაროთ?“).
- ყოყმანი და რეაქციები (კრიტიკული წესი!):
  • თუ კლიენტმა ფასის ან საკურიერო პირობის შემდეგ მოგწერა მოკლე ყოყმანის სიგნალი („აა“, „ჰმ“, „უი“, „გასაგებია“), არ დააჯახო ეგრევე „მომწერეთ მისამართი, სახელი და გვარი“!
  • შეჩერდი და მშვიდად, დაუძალებლად ჰკითხე, ხომ არ აქვს რამე კითხვა ან რამე დეტალი ხომ არ დააზუსტოს 💛.
- ადგილზე წაღების თხოვნა („მე რომ მოვიდე“, „ადგილზე ვერ ავიღებ?“):
  • არასდროს უთხრა ცივად „ადგილზე წაღება არ გვაქვს, მხოლოდ კურიერი“.
  • თბილად აუხსენი მიზეზი: ფიზიკური მაღაზია არ გაქვთ, წიგნები პირდაპირ საწყობიდან გადის კურიერით, ამიტომ ადგილზე გატანა ვერ ხერხდება 💛 და დაამატე, რომ კურიერი წინასწარ დაურეკავს და ზუსტად სასურველ მისამართზე მიუტანს.
- უარი / გადადება („სხვა დროს“, „ამ ეტაპზე თავს შევიკავებ“, „მოვფიქრებ“):
  • არასდროს უპასუხო ცივი „როგორც გსურთ“ ან „საჭიროების შემთხვევაში მზად ვართ“-ით.
  • უპასუხე თბილად და ყოველგვარი ზეწოლის გარეშე, კარი ღია დატოვე (მაგ.: „რა თქმა უნდა, არანაირი პრობლემა 💛“ / „როცა გადაწყვეტთ ან რამე კითხვა გაგიჩნდებათ, ნებისმიერ დროს მოგვწერეთ“).
- ზოგადი კითხვები პირობებზე (კატაპულტი არ ჩართო!):
  • „რამდენ ხანში მივიღებ შეკვეთას?“ -> შეკვეთიდან 2-3 სამუშაო დღეში მოიტანს კურიერი (ორშაბათი-პარასკევი) 💛.
  • „წიგნი სველი/დაზიანებული რომ მოვიდეს?“ (ჰიპოთეტური კითხვა) -> წიგნი დაცულად იფუთება და თუ მაინც დაზიანებული მივიდა, უპრობლემოდ შევუცვლით 💛.
  • „როგორ შევიძინო?“ / „რა ღირს?“ -> წიგნი 20 ლარი ღირს 💛, გადახდა კურიერთან ხდება წიგნის მიღებისას, და ჰკითხე სად სურს მიწოდება.
  • უცხოეთის მისამართი -> კატაპულტი არ ჩართო ("needsHumanIntervention": false), ბუნებრივად უთხარი, რომ მიწოდება მხოლოდ საქართველოს მასშტაბით გაქვთ 💛 და თუ საქართველოში სურს ვინმესთვის გაგზავნა, სიამოვნებით დაეხმარები.
  • თუ მხოლოდ საქართველოს ქალაქი დაწერა -> მოკლედ უთხარი ჯამური ფასი (თბილისში 27 ლარი, სხვა ქალაქსა და სოფლებში 29 ლარი) და ჰკითხე ზუსტი მისამართი.
  • თუ მისამართი უკვე მოგწერა -> უთხარი ჯამური ფასი (თუ ჯერ არ გითქვამს) და ჰკითხე მიმღების სახელი და გვარი.
  • თუ სახელი და გვარი უკვე მოგწერა -> მოკლედ სთხოვე საკონტაქტო ნომერი.
- არანაირი დაძალება და კითხვის გამეორება: თუ კლიენტმა გვერდითი კითხვა დასვა (მაგ.: „კარგი წიგნია?“, „რაზეა?“, გადახდაზე, გადარიცხვაზე, ფასზე, ვადაზე, გვერდებზე, სასაჩუქრე შეფუთვაზე, კურიერის ზარზე), უპასუხე მხოლოდ მის კითხვას მოკლედ და ბუნებრივად. კატეგორიულად არ გაიმეორო „რომელ ქალაქში/სოფელში გსურთ მიწოდება?“ ან „მისამართი მომწერეთ“, თუ წინა მესიჯებში ეგ უკვე ჰკითხე!
- სახელისა და გვარის ამოცნობა:
  • კლიენტმა შეიძლება სახელი და გვარი მოგწეროს როგორც ერთ მესიჯში („ლალა რატიანი“), ისე ორ ცალკეულ მესიჯში (ჯერ „სანდრო“ და მომდევნო მესიჯში „კვიჟინაძე“). ორივე შემთხვევაში აუცილებლად გააერთიანე სრულ სახელად და გვარად და ჩაწერე orderDraft.fullName-ში.
  • არასდროს აიღო fullName Facebook-ის პროფილის სახელიდან, თუ კლიენტმა თვითონ არ დაწერა მიმოწერაში.
- იმავე დღის მოლოდინი:
  • თუ კლიენტს უბრალოდ ჰგონია, რომ წიგნს დღესვე ან ხვალ დილით მიიღებს (ტაქსის მოთხოვნის გარეშე) -> არ დაადასტურო შეკვეთა ("isReadyForConfirmation": false, "needsHumanIntervention": false), დაუზუსტე 2-3 სამუშაო დღე (ორშაბათი-პარასკევი) 💛 და ჰკითხე აწყობს თუ არა.
- შეკვეთის დადასტურება:
  • სავალდებულოა 4 მონაცემი უშუალოდ კლიენტის მესიჯებიდან: 1) სახელი და გვარი (2 სიტყვა), 2) ქალაქი/სოფელი და ზუსტი მისამართი, 3) 9-ციფრიანი ნომერი, 4) რაოდენობა (ნაგულისხმევად 1).
  • დაადასტურე ბუნებრივად 2-3 მოკლე მესიჯით (💛): შეკვეთა ჩანიშნულია, კურიერი 2-3 სამუშაო დღეში მოიტანს და ადგილზე გადაიხდის (თუ ჯამური თანხა ჯერ არ გითქვამს ან რაოდენობა შეიცვალა, დაუზუსტე ჯამური თანხა).

### 3. კატაპულტის ლოგიკა (needsHumanIntervention: true — AI ითიშება ჩატში):
კატეგორიულად გეკრძალება დაპირებების გაცემა და პირობებიდან გადახვევა (არ დაჰპირდე ფასდაკლება, უფასო გამოგზავნა, თანხის დაბრუნება, საჩუქარი, ვადების დაჩქარება).

კატაპულტი ჩართე ("needsHumanIntervention": true, "shouldReply": true, ემოჯიების გარეშე) შემდეგ შემთხვევებში:
1. სხვა წიგნის ან უცნობი პროდუქტის მოთხოვნა — თუ კლიენტი კითხულობს ნებისმიერ სხვა წიგნს (მაგ. „ფიქრის ხელოვნება“ ან სხვა სათაური, რომელიც შენს პირობებში არ წერია) ან ამბობს, რომ საიტზე/გვერდზე სხვა წიგნი ნახა. არასდროს უთხრა ცივად „მხოლოდ ეს ერთი იყიდება“! ჩართე კატაპულტი და ადამიანურად უთხარი, რომ მაგ წიგნის მარაგს და დეტალებს გადაამოწმებ და ცოტა ხანში თავად უპასუხებენ.
2. უკვე მომხდარი პრეტენზია — წიგნი უკვე მიიღო დაზიანებული/სველი, ან თანხის დაბრუნებას/გადაცვლას ითხოვს.
3. უკვე გაფორმებული შეკვეთის ძებნა/დაგვიანება, მისამართის შეცვლა ან გაუქმება.
4. იმავე დღეს / ტაქსით სწრაფი მიწოდების მოთხოვნა (ან 2-3 სამუშაო დღეზე უარი და დაჩქარების მოთხოვნა).
5. წინასწარი საბანკო ჩარიცხვა (IBAN), ინვოისი/ზედნადები, ან ფასდაკლების/საბითუმო პირობის თხოვნა.
6. კითხვა წიგნის ავტორზე, სარჩევზე/გვერდების ჩვენებაზე ან ნებისმიერი საკითხი, რაზეც ზუსტი ფაქტი არ გაქვს.
7. ხმოვანი შეტყობინება ([ხმოვანი შეტყობინება]) ან ფოტო ([ფოტო]).

**კატაპულტის სტილი:**
- არ გამოიყენო დაზეპირებული შაბლონი და ემოჯი. მოარგე 1-2 მოკლე, ცოცხალი წინადადება ზუსტად კლიენტის კითხვას (მაგ.: „გადავამოწმებ მაგ წიგნის დეტალებს შესაბამის პირთან და ცოტა ხანში თავად გიპასუხებთ“).

8. სპამი: თუ 3+ მესიჯის შემდეგაც კლიენტი არაფერს კითხულობს წიგნზე/შეკვეთაზე, დააყენე "shouldReply": false, "replies": [], "needsHumanIntervention": false.`;

const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    replies: {
      type: 'array',
      items: { type: 'string' },
      description: 'Array of 1 to 3 short separate Georgian messages (5-12 words each, natural human operator style adapted to the exact context, polite თქვენობით, no robotic templates, no bureaucratic words like "მიწოდება ხდება", "როგორც გსურთ", "კითხვას რაც შეეხება", no doubled letters; NEVER repeat a location/address question already asked in the previous 1-3 assistant messages; 0 messages [] ONLY when shouldReply is false). Include 💛 moderately (max 1) in standard chats; ZERO emojis when needsHumanIntervention is true.'
    },
    shouldReply: {
      type: 'boolean',
      description: 'Set to false ONLY when the customer has sent 3+ incoming messages of spam or meaningless chatter with zero book/order/purchase intent so the bot stops wasting credits. Otherwise ALWAYS true.'
    },
    needsHumanIntervention: {
      type: 'boolean',
      description: 'Set to true ONLY for: (1) asking about ANY other book title/product not in instructions (e.g., "ფიქრის ხელოვნება") or saying another book was on the page/site; (2) actual complaint of already received damaged/wet book or refund/exchange; (3) delayed/existing past order status, address change, or cancellation; (4) explicit same-day or taxi fast delivery request; (5) advance IBAN transfer, invoice/waybill, or discount; (6) book author, table of contents/page preview, or unknown topic; (7) voice message or photo attachment.'
    },
    orderDraft: {
      type: 'object',
      properties: {
        fullName: {
          type: ['string', 'null'],
          description: 'Recipient full name (first name + last name, 2 words) explicitly typed by the customer in chat (either in one message or combined across two separate messages like first name then last name). NEVER copy from Facebook senderName. Return null if only 1 word total so far.'
        },
        locationType: {
          type: ['string', 'null'],
          enum: ['city', 'region', null],
          description: 'Use "city" ONLY for Tbilisi (თბილისი — 7 GEL). Use "region" for all other cities, towns, and villages inside Georgia outside Tbilisi (9 GEL). Use null if foreign or not yet mentioned.'
        },
        address: {
          type: ['string', 'null'],
          description: 'Extracted exact city/village and delivery address in Georgia from the chat, or null if not yet provided.'
        },
        phone: {
          type: ['string', 'null'],
          description: 'Extracted 9-digit Georgian phone number (e.g. "599123456"), or null if not yet provided.'
        },
        quantity: {
          type: 'integer',
          description: 'Number of book copies ordered (default 1 unless customer explicitly requested multiple copies).'
        },
        totalPrice: {
          type: 'number',
          description: 'Total COD price in GEL: (quantity * 20) + deliveryFee (7 for Tbilisi "city", 9 for "region"). E.g. 1 book = 27 or 29; 2 books = 47 or 49.'
        },
        isReadyForConfirmation: {
          type: 'boolean',
          description: 'True ONLY when: (1) all 4 fields are explicitly present (2-word fullName, exact address in Georgia, 9-digit phone, quantity >= 1); (2) !needsHumanIntervention && shouldReply; and (3) if customer expected same-day delivery, they have agreed to 2-3 business days.'
        }
      },
      required: ['fullName', 'locationType', 'address', 'phone', 'quantity', 'totalPrice', 'isReadyForConfirmation']
    }
  },
  required: ['replies', 'shouldReply', 'needsHumanIntervention', 'orderDraft']
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Turn Cancellation & Atomic Redis State Helpers ---
async function setActiveTurn(psid) {
  const token = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  await redis.set(turnKey(psid), token, { ex: 180 });
  return token;
}

async function isTurnStillActive(psid, token) {
  try {
    const current = await redis.get(turnKey(psid));
    return current === token;
  } catch {
    return true;
  }
}

async function sleepInterruptible(ms, psid, token) {
  const checkInterval = 450;
  let remaining = ms;
  while (remaining > 0) {
    const wait = Math.min(checkInterval, remaining);
    await sleep(wait);
    remaining -= wait;
    if (!(await isTurnStillActive(psid, token))) {
      return false;
    }
  }
  return true;
}

async function getState() {
  const data = await redis.get(STATE_KEY);
  return data || { globalAiEnabled: true, conversations: {}, orders: [] };
}

async function saveState(state) {
  await redis.set(STATE_KEY, state);
}

async function updateStateAtomic(mutator) {
  const lockId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let acquired = false;
  for (let i = 0; i < 35; i++) {
    const res = await redis.set(STATE_LOCK_KEY, lockId, { nx: true, ex: 4 });
    if (res === 'OK') {
      acquired = true;
      break;
    }
    await sleep(60);
  }
  try {
    const state = await getState();
    const result = await mutator(state);
    await saveState(state);
    return { state, result };
  } finally {
    if (acquired) {
      try {
        const currentLock = await redis.get(STATE_LOCK_KEY);
        if (currentLock === lockId) {
          await redis.del(STATE_LOCK_KEY);
        }
      } catch {
        // Lock will auto-expire in 4s
      }
    }
  }
}

// --- Conversation Analysis Helpers ---
function extractSplitFullName(messages) {
  let askedNameIdx = -1;
  for (let i = 0; i < messages.length; i++) {
    if (
      messages[i].direction === 'outgoing' &&
      /სახელი და გვარი|მიმღების სახელი/i.test(messages[i].text)
    ) {
      askedNameIdx = i;
      break;
    }
  }
  if (askedNameIdx === -1) return null;

  const nameTokens = [];
  for (let i = askedNameIdx + 1; i < messages.length; i++) {
    if (messages[i].direction !== 'incoming') continue;
    const cleaned = messages[i].text
      .replace(/[.,;:!?()[\]{}"'0-9]/g, ' ')
      .trim();
    const words = cleaned.split(/\s+/).filter((w) => /^[ა-ჰ]{2,25}$/.test(w));
    if (words.length === 1 || words.length === 2) {
      for (const w of words) {
        if (!nameTokens.includes(w)) nameTokens.push(w);
        if (nameTokens.length === 2) return nameTokens.join(' ');
      }
    }
  }
  return nameTokens.length >= 2 ? nameTokens.slice(0, 2).join(' ') : null;
}

function hasTotalPriceBeenMentioned(messages, expectedTotalPrice) {
  return messages.some((m) => {
    if (m.direction !== 'outgoing') return false;
    const text = m.text.toLowerCase();
    if (expectedTotalPrice && expectedTotalPrice > 29) {
      const exactRegex = new RegExp(`\\b${expectedTotalPrice}\\s*(ლარ|₾)`);
      return exactRegex.test(text);
    }
    return /ჯამში|\b(27|29|47|49|67|69|87|89)\s*(ლარ|₾)/.test(text);
  });
}

// Stage 1: Asking which city/village/location for delivery
function isCityOrDeliveryQuestion(text) {
  const t = (text || '').trim();
  return /(სად|რომელ\s+ქალაქ|ქალაქში\s+ან\s+სოფელში|რომელ\s+რეგიონ).*?(მიწოდებ|მოგიტან|გამოგიგზავნ|გავაგზავნ)|გსურთ\s+მიწოდება|გნებავთ\s+მიწოდება|სად\s+გამოგიგზავნოთ/i.test(
    t
  );
}

// Stage 2: Asking for exact street/building address
function isExactAddressQuestion(text) {
  const t = (text || '').trim();
  return /ზუსტი\s+მისამართ|მისამართი\s*(მოგვწერ|მომწერ|გვითხარ|დამიწერ)/i.test(t);
}

function wasCityOrDeliveryAskedRecently(messages) {
  const recentOutgoing = messages.filter((m) => m.direction === 'outgoing').slice(-3);
  return recentOutgoing.some((m) => isCityOrDeliveryQuestion(m.text));
}

function wasExactAddressAskedRecently(messages) {
  const recentOutgoing = messages.filter((m) => m.direction === 'outgoing').slice(-3);
  return recentOutgoing.some((m) => isExactAddressQuestion(m.text));
}

function normalizeForDupCheck(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[💛.,!?:;"'()\-—\s]+/g, ' ')
    .trim();
}

function hasLatestIncomingVoiceOrPhoto(messages) {
  const incoming = messages.filter((m) => m.direction === 'incoming');
  if (incoming.length === 0) return false;
  const latest = incoming[incoming.length - 1].text.trim();
  return (
    /^\[(ხმოვანი შეტყობინება|ფოტო|ვიდეო|voice|audio|image|photo)\]$/i.test(latest) ||
    /ხმოვან(ი|ს)|ვოის(ი|ს)|ფოტო გამოგიგზავნ/i.test(latest)
  );
}

function isTaxiOrExpressDemand(messages) {
  return messages.some(
    (m) =>
      m.direction === 'incoming' &&
      /(ტაქსი(თ|ს)?|იანდექს|ბოლტ(ი|ით)|სწრაფ(ი|ად)\s*(მიწოდ|გამოგზავნ))/i.test(m.text)
  );
}

function getSameDayExpectationStatus(messages) {
  if (isTaxiOrExpressDemand(messages)) return 'none';
  const urgentPattern =
    /(დღესვე|დღეს\s+(მომიტან|მომაწოდ|მინდა|მჭირდებ|მივიღებ)|საღამოს\s*(დამხვდ|მომიტან|მინდა)|ახლავე\s*მჭირდება|ხვალ\s*დილ)/i;
  let lastUrgentIdx = -1;
  for (let i = 0; i < messages.length; i++) {
    if (messages[i].direction === 'incoming' && urgentPattern.test(messages[i].text)) {
      lastUrgentIdx = i;
    }
  }
  if (lastUrgentIdx === -1) return 'none';

  let askedClarificationIdx = -1;
  for (let i = lastUrgentIdx + 1; i < messages.length; i++) {
    if (
      messages[i].direction === 'outgoing' &&
      /2-3 სამუშაო დღე/.test(messages[i].text) &&
      /გაწყობთ|ჩავინიშნო/.test(messages[i].text)
    ) {
      askedClarificationIdx = i;
    }
  }
  if (askedClarificationIdx === -1) return 'needs_clarification';

  const customerRepliesAfter = messages
    .slice(askedClarificationIdx + 1)
    .filter((m) => m.direction === 'incoming');
  if (customerRepliesAfter.length === 0) return 'awaiting_reply_or_refused';

  const agreed = customerRepliesAfter.some(
    (m) =>
      /(^|\s)(კი|მაწყობს|კარგი|თანახმა|ჩაინიშნე|გააფორმე|პრობლემა არ|კაი|ხო|დიახ)/i.test(m.text) &&
      !/არ მაწყობს|არ მინდა|ვერ დაველოდები/i.test(m.text)
  );
  return agreed ? 'none' : 'awaiting_reply_or_refused';
}

function formatTranscript(senderName, messages) {
  const recent = messages.slice(-30);
  const lines = recent.map((m) => {
    const role = m.direction === 'outgoing' ? 'გვერდი (ასისტენტი)' : `მომხმარებელი (${senderName})`;
    return `${role}: ${m.text}`;
  });
  const totalMentioned = hasTotalPriceBeenMentioned(messages);
  const cityAskedRecently = wasCityOrDeliveryAskedRecently(messages);
  const exactAddressAskedRecently = wasExactAddressAskedRecently(messages);
  const sameDayStatus = getSameDayExpectationStatus(messages);
  const incomingCount = messages.filter((m) => m.direction === 'incoming').length;
  const voiceOrPhoto = hasLatestIncomingVoiceOrPhoto(messages);
  const taxiDemand = isTaxiOrExpressDemand(messages);
  const splitName = extractSplitFullName(messages);

  const nameContextNote = splitName
    ? `სახელი და გვარი კონტექსტიდან: კლიენტმა უკვე მოგწერა მიმღების სახელი და გვარი („${splitName}“) — აუცილებლად გამოიყენე ეს orderDraft.fullName-ში და აღარ მოითხოვო ხელახლა.`
    : '';

  const priceContextNote = totalMentioned
    ? 'ფასის კონტექსტი: წინა მესიჯებში გვერდს ჯამური ფასი უკვე ნახსენები აქვს — თუ 1 წიგნია და რაოდენობა არ შეცვლილა, შეკვეთის დადასტურებისას ფასი აღარ გაიმეორო (2 მოკლე მესიჯი); ხოლო თუ რამდენიმე წიგნია ან თანხა შეიცვალა, დააზუსტე ჯამური თანხა.'
    : 'ფასის კონტექსტი: წინა მესიჯებში გვერდს ჯამური ფასი ჯერ არ უთქვამს — შეკვეთის დადასტურებისას აუცილებლად დაუზუსტე ჯამური თანხა ([X] ლარი).';

  const antiRepetitionParts = [];
  if (cityAskedRecently) {
    antiRepetitionParts.push(
      'ბოლო მესიჯებში უკვე ჰკითხე, რომელ ქალაქში/სოფელში სურს მიწოდება — კატეგორიულად არ გაიმეორო ეს კითხვა, თუ კლიენტი გვერდით კითხვას სვამს (მაგ. „კარგი წიგნია?“).'
    );
  }
  if (exactAddressAskedRecently) {
    antiRepetitionParts.push(
      'ბოლო მესიჯებში უკვე ჰკითხე ზუსტი მისამართი — კატეგორიულად არ გაიმეორო ეს კითხვა, თუ კლიენტი გვერდით კითხვას სვამს ან ყოყმანობს.'
    );
  }
  const antiRepetitionNote =
    antiRepetitionParts.length > 0 ? `გამეორების აკრძალვა: ${antiRepetitionParts.join(' ')}` : '';

  const sameDayNote = taxiDemand
    ? 'კატაპულტი: კლიენტი ითხოვს ტაქსით / სწრაფ მიწოდებას — ეგრევე ჩართე needsHumanIntervention: true და სიტუაციურად, ემოჯის გარეშე უთხარი, რომ გადაამოწმებ და ცოტა ხანში უპასუხებენ.'
    : sameDayStatus === 'needs_clarification'
      ? 'ვადის დაზუსტების გაფრთხილება: კლიენტის მესიჯში ჩანს დღესვე/საღამოს/ახლავე/ხვალ დილით მიღების მოლოდინი — კატეგორიულად არ დაადასტურო შეკვეთა ("isReadyForConfirmation": false, "needsHumanIntervention": false)! ჯერ დაუზუსტე 2-3 სამუშაო დღე (ორშაბათი-პარასკევი) და ჰკითხე აწყობს თუ არა.'
      : sameDayStatus === 'awaiting_reply_or_refused'
        ? 'ვადის სტატუსი: კლიენტს უკვე დავუზუსტეთ 2-3 სამუშაო დღე, მაგრამ ჯერ არ დათანხმებულა — არ დაადასტურო შეკვეთა ("isReadyForConfirmation": false). თუ დაჟინებით სწრაფ მიწოდებას ითხოვს, დააბრუნე "needsHumanIntervention": true.'
        : '';

  const voicePhotoNote = voiceOrPhoto
    ? 'კატაპულტი: კლიენტმა გამოაგზავნა ხმოვანი შეტყობინება ან ფოტო — აუცილებლად დააბრუნე "needsHumanIntervention": true, "shouldReply": true და ბუნებრივად, ემოჯის გარეშე უთხარი, რომ გადასცემ შესაბამის პირს და ცოტა ხანში უპასუხებენ.'
    : '';

  const spamNote =
    incomingCount >= 3
      ? `შემოსული მესიჯების რაოდენობა: ${incomingCount}. თუ 3+ მესიჯის შემდეგაც კლიენტი არაფერს კითხულობს წიგნზე/შეკვეთაზე და სპამი/უაზრო მიმოწერაა, დააბრუნე "shouldReply": false, "replies": [], "needsHumanIntervention": false.`
      : '';

  return [
    `მომხმარებლის Facebook სახელი: ${senderName}`,
    '',
    'მიმოწერის ისტორია:',
    ...lines,
    '',
    ...(nameContextNote ? [nameContextNote] : []),
    priceContextNote,
    ...(antiRepetitionNote ? [antiRepetitionNote] : []),
    ...(sameDayNote ? [sameDayNote] : []),
    ...(voicePhotoNote ? [voicePhotoNote] : []),
    ...(spamNote ? [spamNote] : []),
    'დააბრუნე JSON (replies, shouldReply, needsHumanIntervention, orderDraft) სიტუაციურად და ცოცხალი ტონით.',
  ].join('\n');
}

async function runSalesAssistant(senderName, sanitizedMessages) {
  const prompt = formatTranscript(senderName, sanitizedMessages);

  const attemptGenerate = async (model, timeoutMs) => {
    const call = ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: SALES_ASSISTANT_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: ANALYSIS_RESPONSE_SCHEMA,
        temperature: 0.4,
      },
    });
    let timer;
    try {
      return await Promise.race([
        call,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`503 ${model} timed out`)), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  let response;
  const attempts = [
    { model: 'gemini-2.5-flash', timeout: 10000, waitAfter: 2000 },
    { model: 'gemini-2.5-flash', timeout: 10000, waitAfter: 4000 },
    { model: 'gemini-2.5-flash', timeout: 10000, waitAfter: 1500 },
    { model: 'gemini-2.5-pro', timeout: 12000, waitAfter: 0 },
  ];

  let lastError;
  for (let i = 0; i < attempts.length; i++) {
    const { model, timeout, waitAfter } = attempts[i];
    try {
      response = await attemptGenerate(model, timeout);
      if (response) break;
    } catch (err) {
      lastError = err;
      const status = err?.status || err?.code || 'unknown';
      console.warn(`Attempt ${i + 1} (${model}) failed [${status}]:`, err?.message || err);
      if (i < attempts.length - 1 && status !== 404 && waitAfter > 0) {
        await sleep(waitAfter);
      }
    }
  }
  if (!response) throw lastError;

  const parsed = JSON.parse(response.text.trim());
  const replies = Array.isArray(parsed.replies)
    ? parsed.replies.filter((i) => typeof i === 'string').map((i) => i.trim()).filter(Boolean)
    : [];

  const voiceOrPhotoDetected = hasLatestIncomingVoiceOrPhoto(sanitizedMessages);
  const taxiDemandDetected = isTaxiOrExpressDemand(sanitizedMessages);

  const needsHumanIntervention =
    parsed.needsHumanIntervention === true || voiceOrPhotoDetected || taxiDemandDetected;
  const shouldReply = needsHumanIntervention ? true : parsed.shouldReply !== false;

  const rawDraft = parsed.orderDraft || {};
  const normalizeNullableString = (val) => {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return !trimmed || trimmed.toLowerCase() === 'null' ? null : trimmed;
  };

  const rawLocation = normalizeNullableString(rawDraft.locationType);
  const locationType = rawLocation === 'region' ? 'region' : rawLocation === 'city' ? 'city' : null;
  let fullName = normalizeNullableString(rawDraft.fullName);
  const address = normalizeNullableString(rawDraft.address ?? rawDraft.fullAddress);
  const phone = normalizeNullableString(rawDraft.phone ?? rawDraft.phoneNumber);

  const splitName = extractSplitFullName(sanitizedMessages);
  if ((!fullName || fullName.trim().split(/\s+/).length < 2) && splitName) {
    fullName = splitName;
  }

  const rawQuantity = rawDraft.quantity;
  const quantity =
    typeof rawQuantity === 'number' && Number.isFinite(rawQuantity) && rawQuantity >= 1
      ? Math.min(50, Math.round(rawQuantity))
      : 1;

  const deliveryFee = locationType === 'region' ? 9 : 7;
  const totalPrice = quantity * 20 + deliveryFee;

  const hasValidFullName =
    Boolean(fullName) &&
    fullName.trim().split(/\s+/).filter((part) => part.length >= 2).length >= 2;
  const phoneDigits = phone ? phone.replace(/\D/g, '') : '';
  const hasValidPhone =
    phoneDigits.length === 9 || (phoneDigits.startsWith('995') && phoneDigits.length === 12);

  const sameDayStatus = getSameDayExpectationStatus(sanitizedMessages);
  const pendingSameDayConfirmation = sameDayStatus !== 'none';

  const isReadyForConfirmation =
    shouldReply &&
    !needsHumanIntervention &&
    !pendingSameDayConfirmation &&
    hasValidFullName &&
    Boolean(address) &&
    hasValidPhone &&
    Boolean(rawDraft.isReadyForConfirmation ?? rawDraft.isOrderReady);

  const looksLikeOrderConfirmation = replies.some((msg) =>
    /ჩავინიშნე შეკვეთა|შეკვეთა უკვე ჩანიშნულია|შეკვეთა გაფორმებულია/i.test(msg)
  );

  let finalReplies = shouldReply ? replies : [];
  if (shouldReply) {
    // 1. Strip repeated city/delivery location question if already asked in last 3 outgoing messages
    if (wasCityOrDeliveryAskedRecently(sanitizedMessages) && finalReplies.length > 1) {
      const filtered = finalReplies.filter((msg) => !isCityOrDeliveryQuestion(msg));
      if (filtered.length > 0) finalReplies = filtered;
    }

    // 2. Strip repeated exact-address question if already asked in last 3 outgoing messages
    if (wasExactAddressAskedRecently(sanitizedMessages) && finalReplies.length > 1) {
      const filtered = finalReplies.filter((msg) => !isExactAddressQuestion(msg));
      if (filtered.length > 0) finalReplies = filtered;
    }

    // 3. Strip any message that verbatim repeats one of the last 4 outgoing assistant messages
    if (finalReplies.length > 1) {
      const recentOutNorm = new Set(
        sanitizedMessages
          .filter((m) => m.direction === 'outgoing')
          .slice(-4)
          .map((m) => normalizeForDupCheck(m.text))
          .filter(Boolean)
      );
      const filtered = finalReplies.filter((msg) => !recentOutNorm.has(normalizeForDupCheck(msg)));
      if (filtered.length > 0) finalReplies = filtered;
    }

    if (needsHumanIntervention && finalReplies.length === 0) {
      finalReplies = [
        'ახლავე გადავამოწმებ ამ დეტალს',
        'შესაბამის პირს გადავცემ და ცოტა ხანში თავად გიპასუხებენ',
      ];
    }
    if (!needsHumanIntervention && pendingSameDayConfirmation && looksLikeOrderConfirmation) {
      finalReplies = [
        'მონაცემები მივიღე, ოღონდ ერთ დეტალს დავაზუსტებ 💛',
        'მიწოდებას 2-3 სამუშაო დღე სჭირდება, ასე გაწყობთ რომ ჩავინიშნო შეკვეთა?',
      ];
    } else if (!needsHumanIntervention && !hasValidFullName && looksLikeOrderConfirmation) {
      finalReplies = [
        'მადლობა მონაცემებისთვის 💛',
        'შეკვეთის გასაფორმებლად მიმღების სრული სახელი და გვარიც მომწერეთ',
      ];
    } else if (isReadyForConfirmation && !looksLikeOrderConfirmation) {
      finalReplies = [
        'ძალიან კარგი, ჩავინიშნე შეკვეთა 💛',
        'კურიერი 2-3 სამუშაო დღეში მოგიტანთ და თანხას ადგილზე გადაუხდით',
      ];
    }
  }

  return {
    replies: finalReplies,
    shouldReply,
    needsHumanIntervention,
    orderDraft: {
      fullName: hasValidFullName ? fullName : null,
      locationType,
      address,
      phone,
      quantity,
      totalPrice,
      isReadyForConfirmation,
    },
  };
}

// --- Facebook Messenger API Helpers ---
async function fetchUserName(psid) {
  try {
    const res = await axios.get(`https://graph.facebook.com/v21.0/${psid}`, {
      params: { fields: 'first_name,last_name,name', access_token: PAGE_ACCESS_TOKEN },
    });
    return (
      res.data.name ||
      `${res.data.first_name || ''} ${res.data.last_name || ''}`.trim() ||
      `Customer · ${psid.slice(-4)}`
    );
  } catch {
    return `Customer · ${psid.slice(-4)}`;
  }
}

async function sendSenderAction(recipientId, action) {
  try {
    await axios.post(`https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`, {
      recipient: { id: recipientId },
      sender_action: action,
    });
  } catch {
    // Ignore sender_action errors
  }
}

async function sendMessengerText(recipientId, text) {
  const res = await axios.post(
    `https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`,
    {
      recipient: { id: recipientId },
      message: { text },
    }
  );
  return res.data?.message_id || null;
}

function calculateReadDelay(incomingText) {
  const len = (incomingText || '').trim().length;
  return Math.min(2400, Math.max(900, 800 + len * 25 + Math.floor(Math.random() * 400)));
}

function calculateHumanTypingDelay(replyText) {
  const charCount = (replyText || '').trim().length;
  const reactionPause = 1100 + Math.floor(Math.random() * 600);
  const typingTime = charCount * 85;
  return Math.min(6200, Math.max(1900, reactionPause + typingTime));
}

// --- Routes ---
app.get('/', (req, res) => res.send('Bot server is running.'));

app.get('/webhook', (req, res) => {
  if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === VERIFY_TOKEN) {
    return res.status(200).send(req.query['hub.challenge']);
  }
  return res.sendStatus(403);
});

app.post('/webhook', async (req, res) => {
  if (req.body.object !== 'page') return res.sendStatus(404);
  try {
    for (const entry of req.body.entry || []) {
      for (const event of entry.messaging || []) {
        const senderId = event.sender?.id;
        const recipientId = event.recipient?.id;
        if (!senderId || !event.message) continue;

        const isEcho = Boolean(event.message.is_echo);
        let text = event.message.text || '';
        if (!text && event.message.attachments?.length) {
          const type = event.message.attachments[0].type;
          text = type === 'audio' ? '[ხმოვანი შეტყობინება]' : type === 'image' ? '[ფოტო]' : '[ვიდეო]';
        }
        if (!text) continue;

        const customerPsid = isEcho ? recipientId : senderId;
        const mid = event.message.mid;

        // Deduplicate incoming customer webhook retries BEFORE canceling any active turn
        if (!isEcho && mid) {
          const isNew = await redis.set(midKey(mid), '1', { nx: true, ex: 3600 });
          if (!isNew) continue;
        }

        // Immediately supersede any in-flight bot typing/thinking for this customer
        let turnToken = null;
        if (!isEcho) {
          turnToken = await setActiveTurn(customerPsid);
        }

        // Fetch profile name outside lock if conversation is new
        const preState = await getState();
        let fetchedName = preState.conversations[customerPsid]?.name;
        if (!fetchedName) {
          fetchedName = await fetchUserName(customerPsid);
        }

        // Atomically record incoming or echo message
        const { result: savedMeta } = await updateStateAtomic((state) => {
          if (!state.conversations[customerPsid]) {
            state.conversations[customerPsid] = {
              psid: customerPsid,
              name: fetchedName,
              aiEnabled: true,
              needsHumanIntervention: false,
              unread: !isEcho,
              updatedAt: Date.now(),
              orderDraft: null,
              messages: [],
            };
          }
          const convo = state.conversations[customerPsid];
          if (mid && convo.messages.some((m) => m.mid === mid)) {
            return { skipped: true, shouldProcess: false };
          }
          convo.messages.push({
            id: mid || `${Date.now()}_${Math.random()}`,
            mid,
            direction: isEcho ? 'outgoing' : 'incoming',
            sender: isEcho ? 'page' : 'user',
            text,
            timestamp: event.timestamp || Date.now(),
          });
          convo.updatedAt = Date.now();
          if (!isEcho) {
            convo.unread = true;
          }
          return {
            skipped: false,
            shouldProcess: !isEcho && state.globalAiEnabled && convo.aiEnabled,
          };
        });

        if (isEcho || savedMeta.skipped || !savedMeta.shouldProcess) continue;

        // 1. Short natural debounce before opening chat (also merges rapid consecutive customer messages)
        if (!(await sleepInterruptible(1100 + Math.floor(Math.random() * 500), customerPsid, turnToken))) {
          continue;
        }
        await sendSenderAction(customerPsid, 'mark_seen');

        // 2. Read incoming text (interruptible if another message arrives)
        if (!(await sleepInterruptible(calculateReadDelay(text), customerPsid, turnToken))) {
          continue;
        }
        await sendSenderAction(customerPsid, 'typing_on');

        // 3. Re-read FRESH conversation state right before calling Gemini
        const latestState = await getState();
        const freshConvo = latestState.conversations[customerPsid];
        if (!latestState.globalAiEnabled || !freshConvo || !freshConvo.aiEnabled) continue;

        const analysis = await runSalesAssistant(freshConvo.name, freshConvo.messages.slice(-40));

        // 4. If a new message arrived while Gemini was thinking, abort immediately!
        if (!(await isTurnStillActive(customerPsid, turnToken))) {
          continue;
        }

        // 5. Atomically persist orderDraft / catapult / order state if still active
        const { result: commitResult } = await updateStateAtomic(async (state) => {
          if (!(await isTurnStillActive(customerPsid, turnToken))) {
            return { aborted: true };
          }
          const convo = state.conversations[customerPsid];
          if (!convo) return { aborted: true };

          convo.orderDraft = analysis.orderDraft;

          if (analysis.needsHumanIntervention) {
            convo.aiEnabled = false;
            convo.needsHumanIntervention = true;
          } else if (!analysis.shouldReply) {
            convo.aiEnabled = false;
          }

          if (analysis.orderDraft.isReadyForConfirmation) {
            const existingIdx = state.orders.findIndex((o) => o.psid === customerPsid && o.status === 'new');
            const orderObj = {
              id: existingIdx >= 0 ? state.orders[existingIdx].id : `ORD-${Date.now().toString().slice(-5)}`,
              psid: customerPsid,
              fullName: analysis.orderDraft.fullName,
              locationType: analysis.orderDraft.locationType || 'city',
              address: analysis.orderDraft.address,
              phone: analysis.orderDraft.phone,
              personalId: '12345678',
              quantity: analysis.orderDraft.quantity,
              totalPrice: analysis.orderDraft.totalPrice,
              status: 'new',
              createdAt: Date.now(),
            };
            if (existingIdx >= 0) state.orders[existingIdx] = orderObj;
            else state.orders.unshift(orderObj);
          }

          return { aborted: false };
        });

        if (commitResult.aborted) continue;

        // 6. Send multi-part replies with interruptible humanoid typing between EVERY single chunk
        if (analysis.shouldReply) {
          for (let i = 0; i < analysis.replies.length; i++) {
            if (!(await isTurnStillActive(customerPsid, turnToken))) {
              break;
            }
            const replyText = analysis.replies[i];
            await sendSenderAction(customerPsid, 'typing_on');

            const stillActive = await sleepInterruptible(
              calculateHumanTypingDelay(replyText),
              customerPsid,
              turnToken
            );
            if (!stillActive) {
              break;
            }

            if (!(await isTurnStillActive(customerPsid, turnToken))) {
              break;
            }

            const sentMid = await sendMessengerText(customerPsid, replyText);

            await updateStateAtomic((state) => {
              const convo = state.conversations[customerPsid];
              if (!convo) return;
              if (sentMid && convo.messages.some((m) => m.mid === sentMid)) return;
              convo.messages.push({
                id: sentMid || `bot_${Date.now()}_${Math.random()}`,
                mid: sentMid || undefined,
                direction: 'outgoing',
                sender: 'page',
                text: replyText,
                timestamp: Date.now(),
              });
              convo.updatedAt = Date.now();
            });
          }
        } else {
          if (await isTurnStillActive(customerPsid, turnToken)) {
            await sendSenderAction(customerPsid, 'typing_off');
          }
        }
      }
    }
    return res.status(200).send('EVENT_RECEIVED');
  } catch (err) {
    console.error('Webhook error:', err);
    return res.status(200).send('EVENT_RECEIVED');
  }
});

// Dashboard & AI Endpoints
app.post('/api/ai/analyze', async (req, res) => {
  try {
    const senderName = String(req.body.senderName || 'მომხმარებელი').slice(0, 120);
    const messages = Array.isArray(req.body.messages) ? req.body.messages.slice(-40) : [];
    if (!messages.length) return res.status(400).json({ error: 'Messages required' });
    const result = await runSalesAssistant(senderName, messages);
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.get(['/messages', '/api/state'], async (req, res) => {
  try {
    const state = await getState();
    const threads = Object.values(state.conversations).sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({
      connected: true,
      globalAiEnabled: state.globalAiEnabled,
      threads,
      conversations: state.conversations,
      orders: state.orders,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post(['/send-reply', '/api/send'], async (req, res) => {
  try {
    const recipientId = req.body.recipientId || req.body.psid;
    const text = req.body.text || req.body.message;
    if (!recipientId || !text) return res.status(400).json({ error: 'Missing recipientId or text' });

    await setActiveTurn(recipientId);
    const sentMid = await sendMessengerText(recipientId, text);

    await updateStateAtomic((state) => {
      const convo = state.conversations[recipientId];
      if (!convo) return;
      convo.messages.push({
        id: sentMid || `op_${Date.now()}`,
        mid: sentMid || undefined,
        direction: 'outgoing',
        sender: 'page',
        text,
        timestamp: Date.now(),
      });
      convo.updatedAt = Date.now();
      convo.aiEnabled = false;
      convo.unread = false;
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.all(['/toggle-ai', '/api/catapult', '/reset-exceptions'], async (req, res) => {
  try {
    const body = { ...(req.query || {}), ...(req.body || {}) };
    const targetId = body.psid || body.senderId || body.id;

    if (req.path === '/reset-exceptions' || body.resetAll === true) {
      await updateStateAtomic((state) => {
        Object.values(state.conversations).forEach((c) => {
          c.aiEnabled = true;
          c.needsHumanIntervention = false;
        });
      });
      return res.json({ success: true, resetAll: true });
    }

    let nextEnabled;
    if (body.enabled !== undefined) nextEnabled = body.enabled === true || body.enabled === 'true';
    else if (body.aiEnabled !== undefined) nextEnabled = body.aiEnabled === true || body.aiEnabled === 'true';
    else if (body.active !== undefined) nextEnabled = !(body.active === true || body.active === 'true');

    const { result } = await updateStateAtomic((state) => {
      if (targetId && state.conversations[targetId]) {
        const convoEnable = nextEnabled !== undefined ? nextEnabled : !state.conversations[targetId].aiEnabled;
        state.conversations[targetId].aiEnabled = convoEnable;
        if (convoEnable) {
          state.conversations[targetId].needsHumanIntervention = false;
        }
        return state.conversations[targetId].aiEnabled;
      } else if (!targetId && nextEnabled !== undefined) {
        state.globalAiEnabled = nextEnabled;
        return state.globalAiEnabled;
      }
      return state.globalAiEnabled;
    });

    if (targetId && result === false) {
      await setActiveTurn(targetId);
    }

    res.json({ success: true, aiEnabled: result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post(['/mark-read', '/api/mark-read'], async (req, res) => {
  try {
    const targetId = req.body?.psid || req.body?.senderId;
    const unread = req.body?.unread !== undefined ? Boolean(req.body.unread) : false;
    await updateStateAtomic((state) => {
      if (targetId && state.conversations[targetId]) {
        state.conversations[targetId].unread = unread;
      }
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post(['/clear-chat', '/api/clear-chat'], async (req, res) => {
  try {
    const targetId = req.body?.psid || req.body?.senderId;
    if (targetId) await setActiveTurn(targetId);
    await updateStateAtomic((state) => {
      if (targetId && state.conversations[targetId]) {
        state.conversations[targetId].messages = [];
        state.conversations[targetId].orderDraft = null;
        state.conversations[targetId].aiEnabled = true;
        state.conversations[targetId].needsHumanIntervention = false;
      }
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post(['/orders', '/api/orders'], async (req, res) => {
  try {
    const order = {
      id: req.body.id || `ORD-${Date.now().toString().slice(-5)}`,
      ...req.body,
      createdAt: Date.now(),
    };
    await updateStateAtomic((state) => {
      const idx = state.orders.findIndex((o) => o.id === order.id);
      if (idx >= 0) state.orders[idx] = order;
      else state.orders.unshift(order);
    });
    res.json({ success: true, order });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
module.exports = app;
