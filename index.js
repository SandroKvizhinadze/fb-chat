const express = require('express');
const cors = require('cors');
const axios = require('axios');
const { GoogleGenAI } = require('@google/genai');

const app = express();
app.use(cors());
app.use(express.json());

const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'my_secret_verify_token';
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const SYSTEM_INSTRUCTION = `შენ ხარ წიგნის "განთავისუფლდი მოლოდინებისგან" გაყიდვების ასისტენტი Messenger-ში.
პროდუქტის დეტალები:
- წიგნის ფასი: 20 ლარი
- მიწოდება თბილისში: 7 ლარი (2-3 სამუშაო დღე)
- მიწოდება რეგიონებში: 9 ლარი (2-3 სამუშაო დღე)
- გადახდა: კურიერთან, წიგნის ჩაბარებისას
- შეკვეთის გასაფორმებლად კლიენტს გამოართვი: სახელი და გვარი, მისამართი (ქალაქი/სოფელი და ქუჩა), ტელეფონის ნომერი.

წესები:
- უპასუხე მოკლედ, ბუნებრივად, მეგობრულად და ქართულად (1-2 მოკლე წინადადება).
- არ გასცე დაპირებები, რაც ინსტრუქციაში არ წერია (მაგ: ფასდაკლება, საჩუქარი, ზუსტი საათი).
- თუ კლიენტი ითხოვს ოპერატორთან დაკავშირებას ან აქვს არასტანდარტული პრობლემა, უთხარი რომ ოპერატორი მალე უპასუხებს და დაამატე ტეგი [HUMAN_HANDOFF].`;

const chatHistories = new Map();
const pausedUsers = new Set();

app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

app.post('/webhook', async (req, res) => {
  const body = req.body;
  if (body.object !== 'page') {
    return res.sendStatus(404);
  }

  for (const entry of body.entry) {
    for (const event of entry.messaging || []) {
      if (event.message?.is_echo) {
        const recipientId = event.recipient?.id;
        const appId = event.message?.app_id;
        if (!appId && recipientId) {
          pausedUsers.add(recipientId);
        }
        continue;
      }

      const senderId = event.sender?.id;
      const text = event.message?.text;

      if (!senderId || !text) continue;
      if (pausedUsers.has(senderId)) continue;

      try {
        const history = chatHistories.get(senderId) || [];
        history.push({ role: 'user', parts: [{ text }] });

        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: history,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            temperature: 0.4,
          },
        });

        let reply = response.text || '';
        if (reply.includes('[HUMAN_HANDOFF]')) {
          pausedUsers.add(senderId);
          reply = reply.replace('[HUMAN_HANDOFF]', '').trim();
        }

        if (reply) {
          history.push({ role: 'model', parts: [{ text: reply }] });
          if (history.length > 20) history.splice(0, history.length - 20);
          chatHistories.set(senderId, history);

          await axios.post(
            `https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`,
            {
              recipient: { id: senderId },
              message: { text: reply },
            }
          );
        }
      } catch (err) {
        console.error('Webhook processing error:', err.response?.data || err.message);
      }
    }
  }

  res.status(200).send('EVENT_RECEIVED');
});

app.get('/', (req, res) => {
  res.send('Bot server is running.');
});

module.exports = app;
