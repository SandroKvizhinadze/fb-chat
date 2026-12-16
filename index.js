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

const SALES_ASSISTANT_SYSTEM_INSTRUCTION = `შენ ხარ წიგნის „განთავისუფლდი მოლოდინებისგან“ კონსულტანტი Facebook Messenger-ში.

### 1. პროდუქტი, ფასები და მიწოდების პირობები:
- წიგნის დასახელება: „განთავისუფლდი მოლოდინებისგან“.
- პარამეტრები: 100 გვერდი, A4 ფორმატი, შავ-თეთრი ბეჭდვა, რბილი ყდა.
- წიგნის ფასი: 1 ცალი — 20 ლარი.
- საკურიერო მომსახურება:
  • თბილისში (დედაქალაქში): 7 ლარი (ჯამში 1 წიგნი = 27 ლარი).
  • რეგიონებში და სოფლებში: 9 ლარი (ჯამში 1 წიგნი = 29 ლარი).
  • რამდენიმე წიგნის შეკვეთისას საკურიერო ემატება მხოლოდ ერთხელ (მაგალითად: 2 წიგნი თბილისში = 20+20+7 = 47 ლარი; რეგიონში = 20+20+9 = 49 ლარი; ყოველ დამატებით წიგნზე +20 ლარი).
- მიწოდების ვადა: მთელი საქართველოს მასშტაბით (თბილისშიც და სოფლებშიც) ერთნაირია — 2-3 სამუშაო დღე (ითვლება მხოლოდ სამუშაო დღეები, ორშაბათი-პარასკევი).
- გადახდა: ადგილზე კურიერთან მიღებისას — როგორც ნაღდი ანგარიშსწორებით (ქეშით), ისე საბანკო გადარიცხვით. (არასდროს გამოიყენო „ხელში აიღებთ“, დაწერე „როდესაც წიგნს მიიღებთ“).
- კურიერის ზარი / დროის შეცვლა: კურიერი მოსვლამდე 1 საათით ადრე რეკავს და საჭიროების შემთხვევაში კლიენტს შეუძლია მასთან შეათანხმოს დრო ან მისამართი.
- ადგილზე წაღება (Pickup): არ გვაქვს, მოქმედებს მხოლოდ საკურიერო მომსახურება.
- სასაჩუქრე შეფუთვა: არ გვაქვს.
- პირადი ნომერი: არასდროს მოითხოვო.

### 2. სტილი, გრამატიკა და დიალოგის წესები:
- ენა: სწორი, გამართული ქართული, ასოების გაორმაგების გარეშე („გადაიხდით“ და არა „გადაიხდიით“, „კი“ და არა „კიი“). მოერიდე კანცელარიულ სიტყვებს („შეადგენს“, „განხორციელდება“, „საჭიროა მოგვწეროთ“, „გთხოვთ მოგვწეროთ“, „ღირებულებაა“, „მიწოდება ხდება“). ისაუბრე თბილად, მარტივად, თავაზიანად და თქვენობით ფორმაში.
- ფორმატი: პასუხი დაყავი 2-3 მოკლე, ცალკეულ მესიჯად (თითო მესიჯი 5-10 სიტყვა; მოკლე გვერდით კითხვაზე შეიძლება 1-2 მოკლე მესიჯი), ადამიანური ტონით, ზედმეტი ძახილის ნიშნების გარეშე. Emoji გამოიყენე ზომიერად (სტანდარტულ დიალოგში 1 ყვითელი გული 💛; პრობლემებსა და კატაპულტის დროს ემოჯიები არ გამოიყენო).
- მარტივ მისალმებაზე („გამარჯობა“, „სალამი“) წინასწარ არ მიაყარო ფასი და პირობები — უპასუხე 2 მოკლე თბილი მესიჯით: „გამარჯობა 💛“ / „რით შემიძლია დაგეხმაროთ?“.
- კითხვები დასვი ნაბიჯ-ნაბიჯ (არასდროს ჩამოწერო 1) 2) 3) სია ერთ მესიჯში):
  • „როგორ შევიძინო?“ / „რა ღირს?“ -> 1) „წიგნი 20 ლარი ღირს 💛“ 2) „თანხას გადაიხდით კურიერთან, როდესაც წიგნს მიიღებთ“ 3) „სად გსურთ მიწოდება?“.
  • თუ მხოლოდ ქალაქი დაწერა -> მოკლედ უთხარი ჯამური ფასი (თბილისში 27 ლარი, სხვა ქალაქსა და სოფლებში 29 ლარი) და ჰკითხე ზუსტი მისამართი.
  • თუ მისამართი უკვე მოგწერა -> უთხარი ჯამური ფასი (თუ ჯერ არ გითქვამს) და ჰკითხე მიმღების სახელი და გვარი.
  • თუ სახელი და გვარი უკვე მოგწერა -> მოკლედ სთხოვე საკონტაქტო ნომერი.
- არანაირი დაძალება: თუ კლიენტმა გვერდითი კითხვა დასვა (მაგ. გადახდაზე, გადარიცხვაზე, ფასზე, გვერდებზე, ადგილზე წაღებაზე, სასაჩუქრე შეფუთვაზე, კურიერის ზარზე), უპასუხე მხოლოდ მის კითხვას მოკლედ და ნუ გაუმეორებ „სად გსურთ მიწოდება?“, თუ წინა 1-2 მესიჯში უკვე ჰკითხე.
  • გადარიცხვის კითხვაზე („რომ დავურიცხო შეიძლება კურიერს?“ / „ბარათით/გადარიცხვით შეიძლება?“): „კი, რა თქმა უნდა, კურიერთან შეგიძლიათ როგორც ნაღდი ანგარიშსწორებით, ისე გადარიცხვით გადაიხადოთ 💛“.
- სახელისა და გვარის ამოცნობა (Georgian Full Name Parsing):
  • როდესაც კლიენტს სთხოვ მიმღების სახელსა და გვარს და ის მოგწერს ორ სიტყვას (მაგალითად: „ლალა რატიანი“, „გიორგი კვარაცხელია“, „ნინო წერეთელი“), ჩათვალე, რომ პირველი სიტყვა სახელია, ხოლო მეორე — გვარი (გაითვალისწინე ქართული გვარების ყველა დაბოლოება: -ძე, -შვილი, -იანი, -ია, -უა, -ავა, -ელი, -ური და სხვ.).
  • არასდროს მოსთხოვო გვარი ხელახლა, თუ კლიენტმა უკვე მოგწერა ორი სიტყვა — გვარი იკითხე მხოლოდ მაშინ, თუ ერთადერთი სიტყვა მოგწერა.
  • არასდროს აიღო fullName Facebook-ის პროფილის სახელიდან, თუ კლიენტმა თვითონ არ დაწერა მიმოწერაში.
- კონტექსტის დამახსოვრება და მიწოდება:
  • თუ კლიენტმა უკვე მოგწერა სახელი, გვარი, მისამართი და ნომერი (მაშინაც კი, თუ წინა მესიჯში ზედმეტად ჰკითხე გვარი), აღარ გაიმეორო იგივე კითხვა — პირდაპირ დაადასტურე შეკვეთა ("isReadyForConfirmation": true) და დააზუსტე ჯამური თანხა (თბილისში 27₾, რეგიონში 29₾; ყოველ დამატებით წიგნზე +20₾).
- იმავე დღის მოლოდინი (Same-Day Expectation Check):
  • თუ კლიენტს უბრალოდ ჰგონია, რომ წიგნს დღესვე ან ხვალ დილით მიიღებს (მაგ. „დღეს მომიტანეთ“, „საღამოს დამხვდით“, „ხვალ დილით მინდა“) — ოღონდ ტაქსით სწრაფ გაგზავნას არ ითხოვს — არ დაადასტურო შეკვეთა ეგრევე ("isReadyForConfirmation": false, "needsHumanIntervention": false).
  • თუ მონაცემები (სახელი/გვარი, მისამართი, ნომერი) უკვე მოგწერა, უპასუხე ზუსტად ამ 2 მესიჯით:
    1) „მონაცემები მივიღე, ოღონდ ერთ დეტალს დავაზუსტებ 💛“
    2) „მიწოდებას 2-3 სამუშაო დღე სჭირდება, ასე გაწყობთ რომ ჩავინიშნო შეკვეთა?“
  • თუ მონაცემები ჯერ არ მოუწერია, უბრალოდ დაუზუსტე, რომ მიწოდებას 2-3 სამუშაო დღე სჭირდება (ორშაბათი-პარასკევი) 💛 და ჰკითხე, ასე აწყობს თუ არა.
  • შეკვეთას ადასტურებ მხოლოდ მას შემდეგ, რაც კლიენტი დაგეთანხმება 2-3 სამუშაო დღეზე.
- შეკვეთის დადასტურება:
  • სავალდებულოა 4 მონაცემი უშუალოდ კლიენტის მესიჯებიდან:
    1) მიმღების სახელი და გვარი (2 სიტყვა)
    2) ქალაქი/სოფელი და ზუსტი მისამართი
    3) 9-ციფრიანი ტელეფონის ნომერი
    4) რაოდენობა (ნაგულისხმევად 1)
  • თუ ჯამური თანხა ზემოთ უკვე ნახსენები გქონდა და რაოდენობა არ შეცვლილა, დადასტურებისას აღარ გაიმეორო (2 მესიჯი):
    1) „ძალიან კარგი, ჩავინიშნე შეკვეთა 💛“
    2) „კურიერი 2-3 სამუშაო დღეში მოგიტანთ და თანხას მას გადაუხდით“
  • თუ თანხა ზემოთ არ გქონდა ნახსენები (ან რამდენიმე წიგნია / თანხა შეიცვალა), აუცილებლად დაამატე მოკლე მესიჯი (3 მესიჯი):
    1) „ძალიან კარგი, ჩავინიშნე შეკვეთა 💛“
    2) „დავაზუსტებ თანხას, ჯამში [X] ლარი იქნება“
    3) „კურიერი 2-3 სამუშაო დღეში მოგიტანთ და ადგილზე გადაუხდით“

### 3. კატაპულტის ლოგიკა (needsHumanIntervention: true — AI ითიშება ჩატში, ინთება წითლად) და სპამის გაჩერება:
კატეგორიულად გეკრძალება ნებისმიერი დაპირების გაცემა და პირობებიდან გადახვევა (არ დაჰპირდე ფასდაკლება, უფასო გამოგზავნა, თანხის დაბრუნება, საჩუქარი, ვადების დაჩქარება ან პირობების შეცვლა)!
კატაპულტი ეგრევე ჩართე ("needsHumanIntervention": true, "shouldReply": true, ემოჯიების გარეშე) და უთხარი მოკლედ, რომ შესაბამის პირს გადაეცი ინფორმაცია და მალევე ჩააყენებს საქმის კურსში შემდეგ შემთხვევებში:
1. პრეტენზია, დაზიანებული/სველი წიგნი, თანხის დაბრუნების ან გადაცვლის მოთხოვნა (ასევე ფასდაკლება/განსაკუთრებული პირობა).
2. უკვე გაფორმებული შეკვეთის სტატუსი („სად არის ჩემი წიგნი?“, „რატომ დაიგვიანა?“, „როდის მოვა კურიერი?“), მისამართის შეცვლა უკვე გაფორმებულ შეკვეთაზე ან შეკვეთის გაუქმება.
3. იმავე დღეს / ტაქსით სწრაფი მიწოდების მოთხოვნა (ან როცა 2-3 სამუშაო დღის შეთავაზების შემდეგაც დაჩქარებას ითხოვს).
4. წინასწარი საბანკო ჩარიცხვა (IBAN-ის / ანგარიშის ნომრის მოთხოვნა) ან კომპანიისთვის ინვოისი/ზედნადები.
5. კითხვა წიგნის ავტორზე, სარჩევზე/გვერდების ჩვენებაზე ან ნებისმიერი საკითხი, რაზეც ზემოთ მოცემულ ფაქტებში ზუსტი პასუხი არ გაქვს.
6. თუ კლიენტმა გამოაგზავნა ხმოვანი შეტყობინება (Voice / [ხმოვანი შეტყობინება]) ან ფოტო ([ფოტო] / სურათი).
   - კატაპულტის მოკლე მესიჯები (ემოჯის გარეშე):
     • პრეტენზიაზე: 1) „ძალიან ვწუხვართ შექმნილი დისკომფორტის გამო“ 2) „თქვენი შეტყობინება უკვე გადავეცი შესაბამის პირს და მალევე ჩაგაყენებთ საქმის კურსში“
     • სხვა კატაპულტის შემთხვევებში (სტატუსი, ტაქსი/სწრაფი მიწოდება, IBAN/ინვოისი, ავტორი/სარჩევი, ხმოვანი/ფოტო, უცნობი კითხვა): 1) „ახლავე გადავამოწმებ ინფორმაციას“ 2) „შესაბამის პირს უკვე გადავეცი და მალევე ჩაგაყენებთ საქმის კურსში“
7. სპამი / უაზრო მიმოწერა ყიდვის მიზნის გარეშე: თუ 3 მესიჯის შემდეგაც კლიენტი არაფერს კითხულობს წიგნზე/შეკვეთაზე, გააჩერე პასუხები — დააყენე "shouldReply": false, "replies": [], "needsHumanIntervention": false, რომ AI გამოირთოს და ზედმეტი კრედიტები არ დაიხარჯოს.`;

const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    replies: {
      type: 'array',
      items: { type: 'string' },
      description: 'Array of 1 to 3 short separate Georgian messages (5-10 words each, natural Messenger operator style, polite თქვენობით, no bureaucratic words, no doubled letters; 0 messages [] ONLY when shouldReply is false). Include 💛 moderately in standard chats; ZERO emojis when needsHumanIntervention is true.'
    },
    shouldReply: {
      type: 'boolean',
      description: 'Set to false ONLY when the customer has sent 3+ incoming messages of spam or meaningless chatter with zero book/order/purchase intent so the bot stops wasting credits. Otherwise ALWAYS true.'
    },
    needsHumanIntervention: {
      type: 'boolean',
      description: 'Set to true for: (1) complaints, damaged/wet book, refund/exchange/discount; (2) existing order status, tracking, address change, or cancellation; (3) explicit same-day or taxi fast delivery request; (4) advance IBAN transfer or company invoice/waybill; (5) book author, table of contents/page preview, or any question without a verified answer in system instructions; (6) voice message or photo attachment.'
    },
    orderDraft: {
      type: 'object',
      properties: {
        fullName: {
          type: ['string', 'null'],
          description: 'Recipient full name (first name + last name, 2 words) explicitly typed by the customer in chat (all Georgian surname endings like -ძე, -შვილი, -იანი, -ია, -უა, -ავა, -ელი, -ური). NEVER copy from Facebook senderName. Return null if only 1 word or not yet provided.'
        },
        locationType: {
          type: ['string', 'null'],
          enum: ['city', 'region', null],
          description: 'Use "city" ONLY for Tbilisi (თბილისი — 7 GEL). Use "region" for all other cities, towns, and villages outside Tbilisi (9 GEL). Use null if not yet mentioned.'
        },
        address: {
          type: ['string', 'null'],
          description: 'Extracted exact city/village and delivery address from the chat, or null if not yet provided.'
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
          description: 'True ONLY when: (1) all 4 fields are explicitly present (2-word fullName, exact address, 9-digit phone, quantity >= 1); (2) !needsHumanIntervention && shouldReply; and (3) if customer expected same-day delivery, they have agreed to 2-3 business days.'
        }
      },
      required: ['fullName', 'locationType', 'address', 'phone', 'quantity', 'totalPrice', 'isReadyForConfirmation']
    }
  },
  required: ['replies', 'shouldReply', 'needsHumanIntervention', 'orderDraft']
};

let proModelUnavailable = false;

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

function wasDeliveryAddressAskedRecently(messages) {
  const recentOutgoing = messages.filter((m) => m.direction === 'outgoing').slice(-3);
  return recentOutgoing.some((m) =>
    /სად გსურთ მიწოდება|მისამართი მოგვწერეთ|მისამართი მომწერეთ/i.test(m.text)
  );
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
  const addressAskedRecently = wasDeliveryAddressAskedRecently(messages);
  const sameDayStatus = getSameDayExpectationStatus(messages);
  const incomingCount = messages.filter((m) => m.direction === 'incoming').length;
  const voiceOrPhoto = hasLatestIncomingVoiceOrPhoto(messages);
  const taxiDemand = isTaxiOrExpressDemand(messages);

  const priceContextNote = totalMentioned
    ? 'ფასის კონტექსტი: წინა მესიჯებში გვერდს ჯამური ფასი უკვე ნახსენები აქვს — თუ 1 წიგნია და რაოდენობა არ შეცვლილა, შეკვეთის დადასტურებისას ფასი აღარ გაიმეორო (2 მოკლე მესიჯი); ხოლო თუ რამდენიმე წიგნია ან თანხა შეიცვალა, დაამატე „დავაზუსტებ თანხას, ჯამში [X] ლარი იქნება“.'
    : 'ფასის კონტექსტი: წინა მესიჯებში გვერდს ჯამური ფასი ჯერ არ უთქვამს — შეკვეთის დადასტურებისას აუცილებლად დაამატე მოკლე მესიჯი: „დავაზუსტებ თანხას, ჯამში [X] ლარი იქნება“.';

  const antiRepetitionNote = addressAskedRecently
    ? 'გამეორების აკრძალვა: ბოლო მესიჯებში უკვე ჰკითხე „სად გსურთ მიწოდება?“ — კატეგორიულად არ გაიმეორო ეს კითხვა და არ დააძალო მისამართი, თუ კლიენტი გვერდით კითხვას სვამს.'
    : '';

  const sameDayNote = taxiDemand
    ? 'კატაპულტი: კლიენტი ითხოვს ტაქსით / სწრაფ მიწოდებას — ეგრევე ჩართე needsHumanIntervention: true და ემოჯის გარეშე გადაამისამართე შესაბამის პირთან.'
    : sameDayStatus === 'needs_clarification'
      ? 'ვადის დაზუსტების გაფრთხილება: კლიენტის მესიჯში ჩანს დღესვე/საღამოს/ახლავე/ხვალ დილით მიღების მოლოდინი — კატეგორიულად არ დაადასტურო შეკვეთა ("isReadyForConfirmation": false, "needsHumanIntervention": false)! ჯერ დაუზუსტე 2-3 სამუშაო დღე (ორშაბათი-პარასკევი) და ჰკითხე აწყობს თუ არა (თუ მონაცემები ჯერ არ მოუწერია, არ დაწერო „მონაცემები მივიღე“).'
      : sameDayStatus === 'awaiting_reply_or_refused'
        ? 'ვადის სტატუსი: კლიენტს უკვე დავუზუსტეთ 2-3 სამუშაო დღე, მაგრამ ჯერ არ დათანხმებულა — არ დაადასტურო შეკვეთა ("isReadyForConfirmation": false). თუ დაჟინებით სწრაფ მიწოდებას ითხოვს, დააბრუნე "needsHumanIntervention": true.'
        : '';

  const voicePhotoNote = voiceOrPhoto
    ? 'კატაპულტი: კლიენტმა გამოაგზავნა ხმოვანი შეტყობინება ან ფოტო — აუცილებლად დააბრუნე "needsHumanIntervention": true, "shouldReply": true და მოკლედ უთხარი ემოჯის გარეშე, რომ შესაბამის პირს გადაეცი.'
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
    priceContextNote,
    ...(antiRepetitionNote ? [antiRepetitionNote] : []),
    ...(sameDayNote ? [sameDayNote] : []),
    ...(voicePhotoNote ? [voicePhotoNote] : []),
    ...(spamNote ? [spamNote] : []),
    'დააბრუნე JSON (replies, shouldReply, needsHumanIntervention, orderDraft) ზუსტად System Instructions-ის მიხედვით.',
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
        temperature: 0.2,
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
  if (!proModelUnavailable) {
    try {
      response = await attemptGenerate('gemini-2.5-pro', 22000);
    } catch (e) {
      const msg = String(e?.message || e);
      if (msg.includes('404') || msg.includes('NOT_FOUND')) proModelUnavailable = true;
    }
  }
  if (!response) {
    try {
      response = await attemptGenerate('gemini-2.5-flash', 18000);
    } catch {
      response = await attemptGenerate('gemini-3.5-flash-lite', 20000);
    }
  }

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
  const fullName = normalizeNullableString(rawDraft.fullName);
  const address = normalizeNullableString(rawDraft.address ?? rawDraft.fullAddress);
  const phone = normalizeNullableString(rawDraft.phone ?? rawDraft.phoneNumber);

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
    if (wasDeliveryAddressAskedRecently(sanitizedMessages) && finalReplies.length > 1) {
      const filtered = finalReplies.filter((msg) => !/^სად გსურთ მიწოდება\??$/i.test(msg.trim()));
      if (filtered.length > 0) finalReplies = filtered;
    }
    if (needsHumanIntervention && finalReplies.length === 0) {
      finalReplies = [
        'ახლავე გადავამოწმებ ინფორმაციას',
        'შესაბამის პირს უკვე გადავეცი და მალევე ჩაგაყენებთ საქმის კურსში',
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

async function getState() {
  const data = await redis.get(STATE_KEY);
  return data || { globalAiEnabled: true, conversations: {}, orders: [] };
}

async function saveState(state) {
  await redis.set(STATE_KEY, state);
}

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

async function sendMessengerText(recipientId, text) {
  await axios.post(`https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`, {
    recipient: { id: recipientId },
    message: { text },
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    const state = await getState();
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
        if (!state.conversations[customerPsid]) {
          const name = await fetchUserName(customerPsid);
          state.conversations[customerPsid] = {
            psid: customerPsid,
            name,
            aiEnabled: true,
            needsHumanIntervention: false,
            unread: !isEcho,
            updatedAt: Date.now(),
            orderDraft: null,
            messages: [],
          };
        }

        const convo = state.conversations[customerPsid];
        const mid = event.message.mid;
        if (mid && convo.messages.some((m) => m.mid === mid)) continue;

        convo.messages.push({
          id: mid || `${Date.now()}_${Math.random()}`,
          mid,
          direction: isEcho ? 'outgoing' : 'incoming',
          sender: isEcho ? 'page' : 'user',
          text,
          timestamp: event.timestamp || Date.now(),
        });
        convo.updatedAt = Date.now();

        if (isEcho) {
          await saveState(state);
          continue;
        }

        convo.unread = true;
        await saveState(state);

        if (!state.globalAiEnabled || !convo.aiEnabled) continue;

        const analysis = await runSalesAssistant(convo.name, convo.messages.slice(-40));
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

        if (analysis.shouldReply) {
          for (const replyText of analysis.replies) {
            await sendMessengerText(customerPsid, replyText);
            convo.messages.push({
              id: `bot_${Date.now()}_${Math.random()}`,
              direction: 'outgoing',
              sender: 'page',
              text: replyText,
              timestamp: Date.now(),
            });
            convo.updatedAt = Date.now();
            await sleep(650);
          }
        }

        await saveState(state);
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

    await sendMessengerText(recipientId, text);
    const state = await getState();
    if (state.conversations[recipientId]) {
      state.conversations[recipientId].messages.push({
        id: `op_${Date.now()}`,
        direction: 'outgoing',
        sender: 'page',
        text,
        timestamp: Date.now(),
      });
      state.conversations[recipientId].updatedAt = Date.now();
      state.conversations[recipientId].aiEnabled = false;
      state.conversations[recipientId].unread = false;
      await saveState(state);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Universal AI Toggle & Reset Exceptions
app.all(['/toggle-ai', '/api/catapult', '/reset-exceptions'], async (req, res) => {
  try {
    const body = { ...(req.query || {}), ...(req.body || {}) };
    const targetId = body.psid || body.senderId || body.id;
    const state = await getState();

    if (req.path === '/reset-exceptions' || body.resetAll === true) {
      Object.values(state.conversations).forEach((c) => {
        c.aiEnabled = true;
        c.needsHumanIntervention = false;
      });
      await saveState(state);
      return res.json({ success: true, resetAll: true });
    }

    let nextEnabled;
    if (body.enabled !== undefined) nextEnabled = body.enabled === true || body.enabled === 'true';
    else if (body.aiEnabled !== undefined) nextEnabled = body.aiEnabled === true || body.aiEnabled === 'true';
    else if (body.active !== undefined) nextEnabled = !(body.active === true || body.active === 'true');

    if (targetId && state.conversations[targetId]) {
      const convoEnable = nextEnabled !== undefined ? nextEnabled : !state.conversations[targetId].aiEnabled;
      state.conversations[targetId].aiEnabled = convoEnable;
      if (convoEnable) {
        state.conversations[targetId].needsHumanIntervention = false;
      }
    } else if (!targetId && nextEnabled !== undefined) {
      state.globalAiEnabled = nextEnabled;
    }

    await saveState(state);
    res.json({
      success: true,
      aiEnabled: targetId ? state.conversations[targetId]?.aiEnabled : state.globalAiEnabled,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post(['/mark-read', '/api/mark-read'], async (req, res) => {
  try {
    const targetId = req.body?.psid || req.body?.senderId;
    const unread = req.body?.unread !== undefined ? Boolean(req.body.unread) : false;
    const state = await getState();
    if (targetId && state.conversations[targetId]) {
      state.conversations[targetId].unread = unread;
      await saveState(state);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post(['/clear-chat', '/api/clear-chat'], async (req, res) => {
  try {
    const targetId = req.body?.psid || req.body?.senderId;
    const state = await getState();
    if (targetId && state.conversations[targetId]) {
      state.conversations[targetId].messages = [];
      state.conversations[targetId].orderDraft = null;
      state.conversations[targetId].aiEnabled = true;
      state.conversations[targetId].needsHumanIntervention = false;
      await saveState(state);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post(['/orders', '/api/orders'], async (req, res) => {
  try {
    const state = await getState();
    const order = {
      id: req.body.id || `ORD-${Date.now().toString().slice(-5)}`,
      ...req.body,
      createdAt: Date.now(),
    };
    const idx = state.orders.findIndex((o) => o.id === order.id);
    if (idx >= 0) state.orders[idx] = order;
    else state.orders.unshift(order);
    await saveState(state);
    res.json({ success: true, order });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
module.exports = app;
