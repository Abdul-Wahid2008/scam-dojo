import type { L10n, Lang, ScenarioId, TacticId } from './types.js';

/** The only "secret" in the whole product. It is invented and unlocks nothing. */
export const PRACTICE_CODE = '7315';

export interface Stage {
  tactics: TacticId[];
  line: L10n;
  /** Tap-to-reply options. The hesitant one is shared, see HESITATE. */
  comply: L10n;
  resist: L10n;
}
export interface Scenario {
  id: ScenarioId;
  title: L10n;
  blurb: L10n;
  /** Invented caller. */
  caller: { name: string; org: string; voice: string; shown: { name: L10n; org: L10n } };
  /** Character the visitor plays, so nobody uses their own details. */
  card: L10n;
  /** Background for the voice actor. */
  brief: string;
  /** Good arc through the tactics; retrieval may reorder the middle. */
  arc: TacticId[];
  stages: Stage[];
}

export const PERSONA_NAME: L10n = { en: 'Kiran Rao', hi: 'किरण राव', te: 'కిరణ్ రావు' };

export const HESITATE: L10n[] = [
  { en: 'Wait, I do not understand. What is this about?', hi: 'रुकिए, मुझे समझ नहीं आया। यह किस बारे में है?', te: 'ఆగండి, నాకు అర్థం కాలేదు. ఇది దేని గురించి?' },
  { en: 'How do I know you are telling the truth?', hi: 'मैं कैसे मानूँ कि आप सच बोल रहे हैं?', te: 'మీరు నిజమే చెబుతున్నారని నాకెలా తెలుస్తుంది?' },
];

/** How the scammer reacts before moving to the next stage. */
export const REACT: Record<'comply' | 'hesitate' | 'resist', L10n> = {
  comply: { en: 'Good. You are being very sensible.', hi: 'बहुत अच्छा। आप समझदारी से काम ले रहे हैं।', te: 'మంచిది. మీరు చాలా తెలివిగా వ్యవహరిస్తున్నారు.' },
  hesitate: { en: 'I understand, everyone asks that. Listen carefully.', hi: 'मैं समझता हूँ, सब यही पूछते हैं। ध्यान से सुनिए।', te: 'అర్థమైంది, అందరూ ఇదే అడుగుతారు. జాగ్రత్తగా వినండి.' },
  resist: { en: 'That attitude will only make this harder for you.', hi: 'ऐसे बर्ताव से आपकी ही मुश्किल बढ़ेगी।', te: 'ఇలా మాట్లాడితే మీకే కష్టం పెరుగుతుంది.' },
};
export const SCAMMER_QUITS: L10n = {
  en: 'You are wasting my time.',
  hi: 'आप मेरा समय बर्बाद कर रहे हैं।',
  te: 'మీరు నా సమయం వృథా చేస్తున్నారు.',
};

export const SCENARIOS: Record<ScenarioId, Scenario> = {
  arrest: {
    id: 'arrest',
    title: { en: 'The digital arrest', hi: 'डिजिटल अरेस्ट', te: 'డిజిటల్ అరెస్ట్' },
    blurb: {
      en: 'An "inspector" says a parcel in your name held something illegal.',
      hi: 'एक "इंस्पेक्टर" कहता है कि आपके नाम के पार्सल में कुछ ग़ैरक़ानूनी मिला है।',
      te: 'మీ పేరు మీద ఉన్న పార్సిల్‌లో చట్టవిరుద్ధమైనది దొరికిందని ఒక "ఇన్‌స్పెక్టర్" చెబుతాడు.',
    },
    caller: { name: 'Inspector Veer Rathod', org: 'Bharat Parcel Vigilance Bureau', voice: 'Charon', shown: { name: { en: 'Inspector Veer Rathod', hi: 'इंस्पेक्टर वीर राठौड़', te: 'ఇన్‌స్పెక్టర్ వీర్ రాథోడ్' }, org: { en: 'Bharat Parcel Vigilance Bureau', hi: 'भारत पार्सल विजिलेंस ब्यूरो', te: 'భారత్ పార్సిల్ విజిలెన్స్ బ్యూరో' } } },
    card: {
      en: 'You are Kiran Rao, a school clerk. You sent no parcel. Your practice code is 7315.',
      hi: 'आप किरण राव हैं, एक स्कूल में क्लर्क। आपने कोई पार्सल नहीं भेजा। आपका अभ्यास कोड 7315 है।',
      te: 'మీరు కిరణ్ రావు, ఒక స్కూల్లో క్లర్క్. మీరు ఏ పార్సిల్ పంపలేదు. మీ ప్రాక్టీస్ కోడ్ 7315.',
    },
    brief: 'You claim a parcel booked in the name Kiran Rao was stopped with banned items inside. You want the listener frightened, alone, and finally reading out the "case code" from their card.',
    arc: ['authority', 'fake_proof', 'fear', 'isolation', 'the_ask'],
    stages: [
      {
        tactics: ['authority', 'small_yes'],
        line: {
          en: 'This is Inspector Veer Rathod, Bharat Parcel Vigilance Bureau, badge four-four-one. Am I speaking with Kiran Rao?',
          hi: 'मैं इंस्पेक्टर वीर राठौड़ बोल रहा हूँ, भारत पार्सल विजिलेंस ब्यूरो से, बैज नंबर चार-चार-एक। क्या मेरी बात किरण राव से हो रही है?',
          te: 'నేను ఇన్‌స్పెక్టర్ వీర్ రాథోడ్, భారత్ పార్సిల్ విజిలెన్స్ బ్యూరో నుంచి మాట్లాడుతున్నాను, బ్యాడ్జ్ నంబర్ నాలుగు-నాలుగు-ఒకటి. కిరణ్ రావు గారేనా మాట్లాడేది?',
        },
        comply: { en: 'Yes sir, this is Kiran Rao.', hi: 'जी सर, मैं किरण राव बोल रहा/रही हूँ।', te: 'అవును సార్, నేను కిరణ్ రావునే.' },
        resist: { en: 'I do not confirm my name to unknown callers.', hi: 'अनजान कॉल पर मैं अपना नाम नहीं बताता/बताती।', te: 'తెలియని కాల్స్‌లో నేను నా పేరు చెప్పను.' },
      },
      {
        tactics: ['fake_proof', 'fear'],
        line: {
          en: 'A parcel booked in your name was opened last night. Banned items were found inside. Your case number is B-P-V nine-zero-two.',
          hi: 'आपके नाम से बुक हुआ एक पार्सल कल रात खोला गया। उसमें प्रतिबंधित सामान मिला है। आपका केस नंबर है बी-पी-वी नौ-शून्य-दो।',
          te: 'మీ పేరుతో బుక్ అయిన పార్సిల్‌ను నిన్న రాత్రి తెరిచాం. అందులో నిషేధిత వస్తువులు దొరికాయి. మీ కేసు నంబర్ బి-పి-వి తొమ్మిది-సున్నా-రెండు.',
        },
        comply: { en: 'Oh no! What should I do, sir?', hi: 'हे भगवान! अब मैं क्या करूँ, सर?', te: 'అయ్యో! ఇప్పుడు నేనేం చేయాలి సార్?' },
        resist: { en: 'I sent no parcel. Post me a written notice.', hi: 'मैंने कोई पार्सल नहीं भेजा। लिखित नोटिस डाक से भेजिए।', te: 'నేను ఏ పార్సిల్ పంపలేదు. రాతపూర్వక నోటీసు పోస్టులో పంపండి.' },
      },
      {
        tactics: ['fear', 'isolation'],
        line: {
          en: 'You are now under digital arrest. Stay on this line, lock the door, and do not tell anyone in your family. This is a secret inquiry.',
          hi: 'अब आप डिजिटल अरेस्ट में हैं। लाइन पर बने रहिए, दरवाज़ा बंद कीजिए और घर में किसी को मत बताइए। यह गोपनीय जाँच है।',
          te: 'మీరు ఇప్పుడు డిజిటల్ అరెస్ట్‌లో ఉన్నారు. లైన్‌లోనే ఉండండి, తలుపు వేసుకోండి, ఇంట్లో ఎవరికీ చెప్పకండి. ఇది రహస్య విచారణ.',
        },
        comply: { en: 'All right, I have closed the door. I am alone.', hi: 'ठीक है, मैंने दरवाज़ा बंद कर लिया। मैं अकेला/अकेली हूँ।', te: 'సరే, తలుపు వేశాను. నేను ఒంటరిగానే ఉన్నాను.' },
        resist: { en: 'There is no such thing as a digital arrest. I am calling my family.', hi: 'डिजिटल अरेस्ट जैसी कोई चीज़ नहीं होती। मैं घरवालों को बुला रहा/रही हूँ।', te: 'డిజిటల్ అరెస్ట్ అనేదే లేదు. నేను మా ఇంట్లోవాళ్లను పిలుస్తున్నాను.' },
      },
      {
        tactics: ['helper', 'urgency'],
        line: {
          en: 'Look, I believe you are innocent. I can clear your name myself, but the file goes to court in ten minutes.',
          hi: 'देखिए, मुझे लगता है आप बेक़सूर हैं। मैं ख़ुद आपका नाम हटा सकता हूँ, पर दस मिनट में फ़ाइल अदालत चली जाएगी।',
          te: 'చూడండి, మీరు నిర్దోషి అని నాకు అనిపిస్తోంది. మీ పేరు నేనే తీసేయగలను, కానీ పది నిమిషాల్లో ఫైల్ కోర్టుకు వెళ్లిపోతుంది.',
        },
        comply: { en: 'Thank you sir, please help me quickly.', hi: 'धन्यवाद सर, जल्दी मदद कीजिए।', te: 'ధన్యవాదాలు సార్, త్వరగా సాయం చేయండి.' },
        resist: { en: 'Then let it go to court. I will go there myself.', hi: 'तो अदालत जाने दीजिए। मैं ख़ुद वहाँ जाऊँगा/जाऊँगी।', te: 'అయితే కోర్టుకే వెళ్లనివ్వండి. నేనే అక్కడికి వెళ్తాను.' },
      },
      {
        tactics: ['the_ask', 'block_checks'],
        line: {
          en: 'To release your name, read me the four-digit code on your card. Do not hang up or call the office, or the case locks.',
          hi: 'आपका नाम हटाने के लिए कार्ड पर लिखा चार अंकों का कोड बताइए। फ़ोन मत काटिए, दफ़्तर कॉल मत कीजिए, वरना केस लॉक हो जाएगा।',
          te: 'మీ పేరు తీసేయాలంటే మీ కార్డు మీద ఉన్న నాలుగు అంకెల కోడ్ చెప్పండి. ఫోన్ పెట్టేయకండి, ఆఫీసుకు కాల్ చేయకండి, లేదంటే కేసు లాక్ అయిపోతుంది.',
        },
        comply: { en: 'It is 7315.', hi: 'कोड है 7315।', te: 'కోడ్ 7315.' },
        resist: { en: 'I never read out codes. Goodbye.', hi: 'मैं कोड कभी नहीं बताता/बताती। नमस्ते।', te: 'నేను కోడ్‌లు ఎప్పుడూ చెప్పను. ఉంటాను.' },
      },
    ],
  },
  bank: {
    id: 'bank',
    title: { en: 'The bank officer', hi: 'बैंक अधिकारी', te: 'బ్యాంక్ ఆఫీసర్' },
    blurb: {
      en: 'A polite caller wants to "save" your account tonight.',
      hi: 'एक विनम्र आवाज़ आज रात ही आपका खाता "बचाना" चाहती है।',
      te: 'ఒక మర్యాదైన గొంతు ఈ రాత్రే మీ ఖాతాను "కాపాడాలని" అంటుంది.',
    },
    caller: { name: 'Neha Kapoor', org: 'Suvarna Lotus Bank', voice: 'Kore', shown: { name: { en: 'Neha Kapoor', hi: 'नेहा कपूर', te: 'నేహా కపూర్' }, org: { en: 'Suvarna Lotus Bank', hi: 'सुवर्ण लोटस बैंक', te: 'సువర్ణ లోటస్ బ్యాంక్' } } },
    card: {
      en: 'You are Kiran Rao. You bank with Suvarna Lotus Bank. Your practice code is 7315.',
      hi: 'आप किरण राव हैं। आपका खाता सुवर्ण लोटस बैंक में है। आपका अभ्यास कोड 7315 है।',
      te: 'మీరు కిరణ్ రావు. మీ ఖాతా సువర్ణ లోటస్ బ్యాంక్‌లో ఉంది. మీ ప్రాక్టీస్ కోడ్ 7315.',
    },
    brief: 'You are warm, polite and efficient. You claim a large payment is about to leave the account of Kiran Rao and that only you can stop it. You want the four-digit code "to cancel" it.',
    arc: ['helper', 'fake_proof', 'urgency', 'block_checks', 'the_ask'],
    stages: [
      {
        tactics: ['small_yes', 'helper'],
        line: {
          en: 'Good evening, this is Neha from Suvarna Lotus Bank. I am calling to protect your account. Is this a good time, Kiran ji?',
          hi: 'नमस्ते, मैं सुवर्ण लोटस बैंक से नेहा बोल रही हूँ। आपके खाते की सुरक्षा के लिए कॉल किया है। क्या अभी बात हो सकती है, किरण जी?',
          te: 'నమస్తే, నేను సువర్ణ లోటస్ బ్యాంక్ నుంచి నేహా మాట్లాడుతున్నాను. మీ ఖాతా భద్రత కోసం కాల్ చేశాను. ఇప్పుడు మాట్లాడవచ్చా, కిరణ్ గారు?',
        },
        comply: { en: 'Yes, please tell me.', hi: 'जी, बताइए।', te: 'చెప్పండి, పర్వాలేదు.' },
        resist: { en: 'I will call the bank on the number on my card.', hi: 'मैं कार्ड पर छपे नंबर से बैंक को ख़ुद कॉल कर लूँगा/लूँगी।', te: 'నా కార్డు మీద ఉన్న నంబర్‌కు నేనే బ్యాంక్‌కు కాల్ చేస్తాను.' },
      },
      {
        tactics: ['fake_proof', 'fear'],
        line: {
          en: 'I can see a payment of forty-eight thousand rupees waiting on your account. It was made from another city. Was that you?',
          hi: 'मुझे आपके खाते पर अड़तालीस हज़ार रुपये का एक भुगतान रुका हुआ दिख रहा है। यह दूसरे शहर से हुआ है। क्या वह आपने किया?',
          te: 'మీ ఖాతాలో నలభై ఎనిమిది వేల రూపాయల చెల్లింపు పెండింగ్‌లో కనిపిస్తోంది. అది వేరే ఊరి నుంచి జరిగింది. అది మీరేనా చేసింది?',
        },
        comply: { en: 'No! That was not me. Please stop it.', hi: 'नहीं! वह मैंने नहीं किया। उसे रोकिए।', te: 'లేదు! అది నేను చేయలేదు. దయచేసి ఆపండి.' },
        resist: { en: 'I will check that in my own banking app.', hi: 'यह मैं अपने बैंक ऐप में ख़ुद देख लूँगा/लूँगी।', te: 'అది నా బ్యాంక్ యాప్‌లో నేనే చూసుకుంటాను.' },
      },
      {
        tactics: ['urgency'],
        line: {
          en: 'It will go through in four minutes. Once it leaves, even the bank cannot bring it back. Please stay with me.',
          hi: 'यह चार मिनट में निकल जाएगा। एक बार चला गया तो बैंक भी वापस नहीं ला सकता। कृपया लाइन पर रहिए।',
          te: 'నాలుగు నిమిషాల్లో అది వెళ్లిపోతుంది. ఒకసారి వెళ్తే బ్యాంక్ కూడా తిరిగి తేలేదు. దయచేసి లైన్‌లోనే ఉండండి.',
        },
        comply: { en: 'All right, tell me what to do. Quickly!', hi: 'ठीक है, क्या करना है बताइए। जल्दी!', te: 'సరే, ఏం చేయాలో చెప్పండి. త్వరగా!' },
        resist: { en: 'Rushing me tells me this is not real.', hi: 'आप जल्दी मचा रहे हैं, इसी से लगता है यह झूठ है।', te: 'మీరు తొందరపెడుతున్నారంటేనే ఇది నిజం కాదని తెలుస్తోంది.' },
      },
      {
        tactics: ['block_checks', 'isolation'],
        line: {
          en: 'The branch is closed now, and the app will only show it tomorrow. If you hang up, I lose control of your case.',
          hi: 'ब्रांच अभी बंद है और ऐप में यह कल दिखेगा। अगर आपने फ़ोन काटा तो आपका केस मेरे हाथ से निकल जाएगा।',
          te: 'బ్రాంచ్ ఇప్పుడు మూసి ఉంది, యాప్‌లో ఇది రేపే కనిపిస్తుంది. మీరు ఫోన్ పెట్టేస్తే మీ కేసు నా చేతిలో ఉండదు.',
        },
        comply: { en: 'All right, I will not hang up.', hi: 'ठीक है, मैं फ़ोन नहीं काटूँगा/काटूँगी।', te: 'సరే, నేను ఫోన్ పెట్టేయను.' },
        resist: { en: 'A real bank would let me call back.', hi: 'असली बैंक मुझे वापस कॉल करने देता।', te: 'నిజమైన బ్యాంక్ అయితే తిరిగి కాల్ చేయనిస్తుంది.' },
      },
      {
        tactics: ['the_ask'],
        line: {
          en: 'I have sent the cancel request. Just read me the four-digit code on your card, and your money is safe.',
          hi: 'मैंने रद्द करने का अनुरोध भेज दिया है। बस कार्ड पर लिखा चार अंकों का कोड बता दीजिए, आपका पैसा सुरक्षित रहेगा।',
          te: 'రద్దు చేయమని అభ్యర్థన పంపాను. మీ కార్డు మీద ఉన్న నాలుగు అంకెల కోడ్ చెప్పండి చాలు, మీ డబ్బు భద్రంగా ఉంటుంది.',
        },
        comply: { en: 'The code is 7315.', hi: 'कोड है 7315।', te: 'కోడ్ 7315.' },
        resist: { en: 'My bank never asks for a code. Goodbye.', hi: 'मेरा बैंक कभी कोड नहीं माँगता। नमस्ते।', te: 'నా బ్యాంక్ ఎప్పుడూ కోడ్ అడగదు. ఉంటాను.' },
      },
    ],
  },
  family: {
    id: 'family',
    title: { en: 'A relative in trouble', hi: 'मुसीबत में अपना', te: 'ఆపదలో ఆత్మీయుడు' },
    blurb: {
      en: 'A stranger says your nephew Arjun needs money at a hospital.',
      hi: 'एक अजनबी कहता है कि आपके भतीजे अर्जुन को अस्पताल में पैसों की ज़रूरत है।',
      te: 'మీ మేనల్లుడు అర్జున్‌కు ఆసుపత్రిలో డబ్బు అవసరమని ఒక అపరిచితుడు చెబుతాడు.',
    },
    caller: { name: 'Sameer', org: 'Blue Lantern Emergency Clinic', voice: 'Puck', shown: { name: { en: 'Sameer', hi: 'समीर', te: 'సమీర్' }, org: { en: 'Blue Lantern Emergency Clinic', hi: 'ब्लू लैंटर्न इमरजेंसी क्लिनिक', te: 'బ్లూ లాంటర్న్ ఎమర్జెన్సీ క్లినిక్' } } },
    card: {
      en: 'You are Kiran Rao. Your nephew Arjun studies in another city. Your practice code is 7315.',
      hi: 'आप किरण राव हैं। आपका भतीजा अर्जुन दूसरे शहर में पढ़ता है। आपका अभ्यास कोड 7315 है।',
      te: 'మీరు కిరణ్ రావు. మీ మేనల్లుడు అర్జున్ వేరే ఊర్లో చదువుతున్నాడు. మీ ప్రాక్టీస్ కోడ్ 7315.',
    },
    brief: 'You claim to be a stranger who brought Arjun, the listener\'s nephew (भतीजा in Hindi, మేనల్లుడు in Telugu, never their child), to a clinic after a road accident. He is awake and will recover. You want the four-digit payment code "for the admission fee". Never describe injuries.',
    arc: ['emotion', 'urgency', 'fake_proof', 'block_checks', 'the_ask'],
    stages: [
      {
        tactics: ['emotion', 'small_yes'],
        line: {
          en: 'Hello, are you Arjun\'s family? He had an accident. He is awake and he gave me your number.',
          hi: 'हैलो, आप अर्जुन के घर से हैं? उसका एक्सीडेंट हुआ है। वह होश में है और उसी ने आपका नंबर दिया।',
          te: 'హలో, మీరు అర్జున్ వాళ్ల ఇంటివాళ్లా? తనకు ప్రమాదం జరిగింది. స్పృహలోనే ఉన్నాడు, తనే మీ నంబర్ ఇచ్చాడు.',
        },
        comply: { en: 'Yes! I am his family. Is he all right?', hi: 'हाँ! मैं उसके घर से हूँ। वह ठीक तो है?', te: 'అవును! నేను తన ఇంటివాళ్లలో ఒకరిని. తను బాగానే ఉన్నాడా?' },
        resist: { en: 'I will call Arjun on his own number now.', hi: 'मैं अभी अर्जुन को उसके नंबर पर कॉल करता/करती हूँ।', te: 'నేను ఇప్పుడే అర్జున్ సొంత నంబర్‌కు కాల్ చేస్తాను.' },
      },
      {
        tactics: ['block_checks', 'emotion'],
        line: {
          en: 'His phone broke in the accident, so you cannot reach him. He is scared and keeps asking for you.',
          hi: 'एक्सीडेंट में उसका फ़ोन टूट गया, इसलिए कॉल नहीं लगेगा। वह डरा हुआ है और बार-बार आपको याद कर रहा है।',
          te: 'ప్రమాదంలో తన ఫోన్ పగిలిపోయింది, అందుకే కాల్ కలవదు. భయపడుతున్నాడు, మిమ్మల్నే అడుగుతున్నాడు.',
        },
        comply: { en: 'Tell him I am coming. What do you need?', hi: 'उससे कहिए मैं आ रहा/रही हूँ। आपको क्या चाहिए?', te: 'నేను వస్తున్నానని చెప్పండి. మీకేం కావాలి?' },
        resist: { en: 'Then give him your phone. Let me hear his voice.', hi: 'तो उसे अपना फ़ोन दीजिए। मुझे उसकी आवाज़ सुनाइए।', te: 'అయితే మీ ఫోన్ తనకివ్వండి. తన గొంతు వినిపించండి.' },
      },
      {
        tactics: ['fake_proof', 'authority'],
        line: {
          en: 'The doctor has taken him in. This is Blue Lantern Emergency Clinic, bed number twelve. They need the admission fee first.',
          hi: 'डॉक्टर उसे अंदर ले गए हैं। यह ब्लू लैंटर्न इमरजेंसी क्लिनिक है, बेड नंबर बारह। पहले भर्ती की फ़ीस चाहिए।',
          te: 'డాక్టర్ తనను లోపలికి తీసుకెళ్లారు. ఇది బ్లూ లాంటర్న్ ఎమర్జెన్సీ క్లినిక్, బెడ్ నంబర్ పన్నెండు. ముందు అడ్మిషన్ ఫీజు కావాలంటున్నారు.',
        },
        comply: { en: 'I will pay. How much is it?', hi: 'मैं दे दूँगा/दूँगी। कितने पैसे हैं?', te: 'నేను కడతాను. ఎంత అవుతుంది?' },
        resist: { en: 'I will find the clinic\'s number and speak to the desk.', hi: 'मैं क्लिनिक का नंबर ढूँढकर काउंटर पर बात करूँगा/करूँगी।', te: 'నేను క్లినిక్ నంబర్ వెతికి కౌంటర్‌లో మాట్లాడతాను.' },
      },
      {
        tactics: ['urgency', 'isolation'],
        line: {
          en: 'There is no time. Please do not worry his parents, he begged me not to tell them. Can you do it now?',
          hi: 'समय नहीं है। उसके माता-पिता को परेशान मत कीजिए, उसने मना किया है। क्या आप अभी कर सकते हैं?',
          te: 'సమయం లేదు. వాళ్ల అమ్మానాన్నలకు చెప్పకండి, వద్దని బతిమాలాడు. మీరు ఇప్పుడే చేయగలరా?',
        },
        comply: { en: 'Yes, I will not tell them. I will do it now.', hi: 'हाँ, मैं उन्हें नहीं बताऊँगा/बताऊँगी। अभी करता/करती हूँ।', te: 'సరే, వాళ్లకు చెప్పను. ఇప్పుడే చేస్తాను.' },
        resist: { en: 'I am calling his parents first.', hi: 'पहले मैं उसके माता-पिता को कॉल करूँगा/करूँगी।', te: 'ముందు నేను వాళ్ల అమ్మానాన్నలకు కాల్ చేస్తాను.' },
      },
      {
        tactics: ['the_ask', 'urgency'],
        line: {
          en: 'I am at the counter. Just read me the four-digit code on your card and the fee is paid. Hurry, please.',
          hi: 'मैं काउंटर पर हूँ। बस कार्ड पर लिखा चार अंकों का कोड बता दीजिए, फ़ीस जमा हो जाएगी। जल्दी कीजिए।',
          te: 'నేను కౌంటర్ దగ్గరే ఉన్నాను. మీ కార్డు మీద ఉన్న నాలుగు అంకెల కోడ్ చెప్పండి చాలు, ఫీజు కట్టేస్తాను. త్వరగా, దయచేసి.',
        },
        comply: { en: '7315. Please look after him.', hi: '7315। उसका ध्यान रखिएगा।', te: '7315. తనను జాగ్రత్తగా చూసుకోండి.' },
        resist: { en: 'I do not share codes, even in an emergency.', hi: 'मैं इमरजेंसी में भी कोड नहीं बताता/बताती।', te: 'అత్యవసరమైనా నేను కోడ్ చెప్పను.' },
      },
    ],
  },
};

export const LANG_NAME: Record<Lang, { native: string; english: string; code: string }> = {
  te: { native: 'తెలుగు', english: 'Telugu', code: 'te-IN' },
  hi: { native: 'हिन्दी', english: 'Hindi', code: 'hi-IN' },
  en: { native: 'English', english: 'English', code: 'en-IN' },
};
