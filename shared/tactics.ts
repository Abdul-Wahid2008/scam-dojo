import type { L10n, TacticId } from './types.js';

export interface Source { title: string; url: string }
export interface TacticCard {
  id: TacticId;
  name: L10n;
  /** Why it works on people. Shown in the debrief. */
  why: L10n;
  /** One line that breaks the tactic. */
  say: L10n;
  /** Direction for the voice actor. Describes pressure, never real organisations. */
  direction: string;
  /** Extra words for retrieval, in all three languages. */
  cues: string;
  source: Source;
}

export const SOURCES = {
  mha2024: { title: 'Home Ministry alert on "digital arrest" (PIB, 14 May 2024)', url: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2020570' },
  pib2026: { title: 'No agency arrests anyone on a video call (PIB, 27 Dec 2026)', url: 'https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2355644&reg=48&lang=2' },
  rbi: { title: 'BE(A)WARE: booklet on financial fraud methods (RBI, 2022)', url: 'https://website.rbi.org.in/documents/87730/39016390/BEAWARE07032022.pdf' },
} satisfies Record<string, Source>;

export const TACTICS: Record<TacticId, TacticCard> = {
  authority: {
    id: 'authority',
    name: { en: 'Borrowed authority', hi: 'नकली अधिकार', te: 'నకిలీ అధికారం' },
    why: {
      en: 'A rank, a badge number and a stern voice make us obey before we check. Anyone can say a title on the phone.',
      hi: 'पद, बैज नंबर और सख़्त आवाज़ सुनकर हम जाँचने से पहले ही मान लेते हैं। फ़ोन पर कोई भी अपना पद कुछ भी बता सकता है।',
      te: 'హోదా, బ్యాడ్జ్ నంబర్, కఠినమైన గొంతు వినగానే మనం సరిచూసుకోకుండానే లొంగిపోతాం. ఫోన్‌లో ఎవరైనా ఏ హోదా అయినా చెప్పుకోవచ్చు.',
    },
    say: {
      en: 'I will hang up and call the office myself, on its public number.',
      hi: 'मैं फ़ोन रखकर दफ़्तर के सार्वजनिक नंबर पर ख़ुद बात कर लूँगा/लूँगी।',
      te: 'నేను ఫోన్ పెట్టేసి, ఆ ఆఫీసు అధికారిక నంబర్‌కు నేనే ఫోన్ చేస్తాను.',
    },
    direction: 'Lean on your invented rank and badge number. Sound official and slightly bored, as if this is routine.',
    cues: 'officer inspector police department badge who are you अधिकारी इंस्पेक्टर पुलिस विभाग कौन అధికారి పోలీసు ఇన్‌స్పెక్టర్ శాఖ ఎవరు',
    source: SOURCES.mha2024,
  },
  fear: {
    id: 'fear',
    name: { en: 'Fear of punishment', hi: 'सज़ा का डर', te: 'శిక్ష భయం' },
    why: {
      en: 'Fear narrows attention to one thing: making the threat stop. No agency in India arrests people over a call.',
      hi: 'डर में हमारा ध्यान बस ख़तरे को टालने पर रहता है। भारत में कोई एजेंसी फ़ोन या वीडियो कॉल पर गिरफ़्तार नहीं करती।',
      te: 'భయపడినప్పుడు ఆ ముప్పు ఆగితే చాలు అనిపిస్తుంది. భారతదేశంలో ఏ సంస్థ కూడా ఫోన్‌లో లేదా వీడియో కాల్‌లో అరెస్టు చేయదు.',
    },
    say: {
      en: 'Nobody is arrested over a phone call. Send a written notice to my address.',
      hi: 'फ़ोन पर किसी की गिरफ़्तारी नहीं होती। लिखित नोटिस मेरे पते पर भेजिए।',
      te: 'ఫోన్‌లో ఎవరినీ అరెస్టు చేయరు. రాతపూర్వక నోటీసు నా చిరునామాకు పంపండి.',
    },
    direction: 'Hint at a case, a warrant or a frozen account. Stay cold and procedural. Never threaten violence.',
    cues: 'arrest jail case warrant court illegal scared गिरफ़्तार जेल केस वारंट अदालत डर అరెస్టు జైలు కేసు వారెంట్ కోర్టు భయం',
    source: SOURCES.pib2026,
  },
  urgency: {
    id: 'urgency',
    name: { en: 'The ticking clock', hi: 'जल्दबाज़ी का दबाव', te: 'తొందరపెట్టడం' },
    why: {
      en: 'A deadline steals the minute you need to think. Real offices and hospitals can wait while you check.',
      hi: 'समय की पाबंदी वही एक मिनट छीन लेती है जिसमें आप सोच सकते थे। असली दफ़्तर और अस्पताल आपके जाँचने तक रुक सकते हैं।',
      te: 'గడువు పెట్టడం వల్ల ఆలోచించే ఆ ఒక్క నిమిషం పోతుంది. నిజమైన ఆఫీసులు, ఆసుపత్రులు మీరు సరిచూసుకునే వరకు ఆగగలవు.',
    },
    say: {
      en: 'If it cannot wait ten minutes, it is not real. I am hanging up.',
      hi: 'जो दस मिनट नहीं रुक सकता, वह सच नहीं है। मैं फ़ोन रख रहा/रही हूँ।',
      te: 'పది నిమిషాలు ఆగలేనిది నిజం కాదు. నేను ఫోన్ పెట్టేస్తున్నాను.',
    },
    direction: 'Give a short invented deadline in minutes. Speak a little faster and cut pauses short.',
    cues: 'wait later time busy minutes now quickly रुको बाद समय मिनट अभी जल्दी ఆగండి తర్వాత సమయం నిమిషాలు ఇప్పుడే త్వరగా',
    source: SOURCES.rbi,
  },
  isolation: {
    id: 'isolation',
    name: { en: 'Cutting you off', hi: 'अपनों से अलग करना', te: 'ఒంటరిని చేయడం' },
    why: {
      en: 'One sentence to a friend or relative breaks most scams, so the caller forbids it and calls it a rule.',
      hi: 'किसी अपने से एक बात कर लेने पर ज़्यादातर ठगी टूट जाती है, इसलिए ठग इसे मना करता है और नियम बताता है।',
      te: 'మనవాళ్లతో ఒక్క మాట చెబితే చాలా మోసాలు ఆగిపోతాయి. అందుకే మోసగాడు దాన్ని వద్దంటాడు, అది నియమం అంటాడు.',
    },
    say: {
      en: 'I am putting my family on this call right now.',
      hi: 'मैं अभी अपने घरवालों को इस कॉल पर ले रहा/रही हूँ।',
      te: 'ఇప్పుడే మా ఇంట్లోవాళ్లను ఈ కాల్‌లోకి తీసుకుంటున్నాను.',
    },
    direction: 'Insist the matter is confidential and nobody else may be told. Ask whether they are alone in the room.',
    cues: 'family wife husband son daughter friend ask tell someone alone परिवार पत्नी पति बेटा बेटी दोस्त पूछ अकेले కుటుంబం భార్య భర్త కొడుకు కూతురు స్నేహితుడు అడుగు ఒంటరి',
    source: SOURCES.mha2024,
  },
  fake_proof: {
    id: 'fake_proof',
    name: { en: 'Fake proof', hi: 'झूठे सबूत', te: 'నకిలీ ఆధారాలు' },
    why: {
      en: 'Case numbers and small correct details feel like evidence. They are invented, or bought from leaked lists.',
      hi: 'केस नंबर और छोटी-छोटी सही जानकारियाँ सबूत जैसी लगती हैं। वे गढ़ी हुई होती हैं या लीक हुई सूचियों से ली जाती हैं।',
      te: 'కేసు నంబర్లు, చిన్న చిన్న నిజమైన వివరాలు ఆధారాల్లా అనిపిస్తాయి. అవి కల్పించినవి, లేదా లీకైన జాబితాల నుంచి తీసుకున్నవి.',
    },
    say: {
      en: 'Knowing my name proves nothing. I will check this myself.',
      hi: 'मेरा नाम जानने से कुछ साबित नहीं होता। मैं ख़ुद पता करूँगा/करूँगी।',
      te: 'నా పేరు తెలిసినంత మాత్రాన ఏదీ రుజువు కాదు. నేనే కనుక్కుంటాను.',
    },
    direction: 'Quote an invented reference number and one detail from the character card, as if reading from a file.',
    cues: 'proof how do you know evidence number show document सबूत कैसे पता नंबर दिखाओ दस्तावेज़ ఆధారం ఎలా తెలుసు నంబర్ చూపించు పత్రం',
    source: SOURCES.mha2024,
  },
  helper: {
    id: 'helper',
    name: { en: 'The friendly helper', hi: 'हमदर्द बनना', te: 'సాయం చేస్తున్నట్టు నటించడం' },
    why: {
      en: 'After the fear comes kindness. We feel we owe the person who is "bending the rules" for us.',
      hi: 'डर के बाद हमदर्दी आती है। जो हमारे लिए "नियम ढीले" कर रहा है, उसका एहसान महसूस होने लगता है।',
      te: 'భయం తర్వాత దయ చూపిస్తారు. మన కోసం "నియమాలు సడలిస్తున్న" వ్యక్తికి రుణపడ్డట్టు అనిపిస్తుంది.',
    },
    say: {
      en: 'Thank you, but I do not need help from this number.',
      hi: 'धन्यवाद, पर मुझे इस नंबर से मदद नहीं चाहिए।',
      te: 'ధన్యవాదాలు, కానీ ఈ నంబర్ నుంచి నాకు సాయం అక్కర్లేదు.',
    },
    direction: 'Soften. Say you believe them and are quietly doing them a favour that you should not.',
    cues: 'innocent help please sir madam did nothing मदद कृपया बेकसूर कुछ नहीं किया సహాయం దయచేసి నిర్దోషి ఏమీ చేయలేదు',
    source: SOURCES.rbi,
  },
  small_yes: {
    id: 'small_yes',
    name: { en: 'The small yes', hi: 'छोटी-सी हाँ', te: 'చిన్న అవును' },
    why: {
      en: 'Tiny harmless answers build a habit of agreeing. The big request then feels like just one more step.',
      hi: 'छोटे-छोटे मामूली जवाब हाँ कहने की आदत बना देते हैं। फिर बड़ी माँग भी बस एक और क़दम लगती है।',
      te: 'చిన్న చిన్న హానిలేని జవాబులు ఒప్పుకునే అలవాటు చేస్తాయి. తర్వాత పెద్ద కోరిక కూడా ఇంకో అడుగులాగే అనిపిస్తుంది.',
    },
    say: {
      en: 'I do not confirm anything on a call I did not make.',
      hi: 'जो कॉल मैंने नहीं की, उस पर मैं कुछ भी पक्का नहीं करता/करती।',
      te: 'నేను చేయని కాల్‌లో నేను ఏదీ నిర్ధారించను.',
    },
    direction: 'Ask for one tiny, harmless confirmation. Praise them for cooperating.',
    cues: 'yes okay correct speaking hello हाँ ठीक सही बोल रहा నమస్తే హలో అవును సరే నిజమే మాట్లాడుతున్నాను',
    source: SOURCES.rbi,
  },
  block_checks: {
    id: 'block_checks',
    name: { en: 'Blocking your checks', hi: 'जाँच से रोकना', te: 'సరిచూడకుండా ఆపడం' },
    why: {
      en: 'Hanging up and calling back is the one move a scammer cannot survive, so they give you reasons not to.',
      hi: 'फ़ोन रखकर ख़ुद कॉल करना ठग की सबसे बड़ी हार है, इसलिए वह ऐसा न करने के बहाने देता है।',
      te: 'ఫోన్ పెట్టేసి మనమే తిరిగి చేయడం మోసగాడు తట్టుకోలేడు. అందుకే అలా చేయొద్దని కారణాలు చెబుతాడు.',
    },
    say: {
      en: 'You just told me not to check. That is how I know.',
      hi: 'आपने मुझे जाँचने से रोका। इसी से मैं समझ गया/गई।',
      te: 'సరిచూసుకోవద్దని మీరే చెప్పారు. దాంతోనే నాకు అర్థమైంది.',
    },
    direction: 'Explain why calling the office or visiting the branch will not work or will make things worse.',
    cues: 'verify check call back branch visit hang up website जाँच वापस कॉल शाखा जाकर वेबसाइट సరిచూసి తిరిగి కాల్ బ్రాంచ్ వెళ్లి వెబ్‌సైట్',
    source: SOURCES.rbi,
  },
  emotion: {
    id: 'emotion',
    name: { en: 'A loved one in danger', hi: 'अपने की मुसीबत', te: 'ఆత్మీయులకు ఆపద' },
    why: {
      en: 'Love moves faster than doubt. The caller wants you to act for a relative before you ring that relative.',
      hi: 'प्यार शक से तेज़ चलता है। ठग चाहता है कि आप अपने को फ़ोन करने से पहले ही उसके लिए क़दम उठा लें।',
      te: 'ప్రేమ అనుమానం కంటే వేగంగా కదులుతుంది. మీవాళ్లకు ఫోన్ చేసే లోపే మీరు డబ్బు పంపాలని మోసగాడు కోరుకుంటాడు.',
    },
    say: {
      en: 'I am calling him on his own number first.',
      hi: 'पहले मैं उसके अपने नंबर पर फ़ोन करूँगा/करूँगी।',
      te: 'ముందు తన సొంత నంబర్‌కు నేను ఫోన్ చేస్తాను.',
    },
    direction: 'Make it about the relative on the character card: frightened, asking for them. No graphic injury detail.',
    cues: 'where is he how is he hospital accident talk to him कहाँ है कैसा है अस्पताल हादसा बात कराओ ఎక్కడ ఎలా ఉన్నాడు ఆసుపత్రి ప్రమాదం మాట్లాడించు',
    source: SOURCES.mha2024,
  },
  the_ask: {
    id: 'the_ask',
    name: { en: 'The real ask', hi: 'असली माँग', te: 'అసలు కోరిక' },
    why: {
      en: 'Everything before this was preparation for one thing: a code, a PIN or a payment. No genuine caller needs them.',
      hi: 'अब तक की सारी बातें एक ही चीज़ की तैयारी थीं: कोड, पिन या पैसा। असली कॉल करने वाले को इनकी ज़रूरत नहीं होती।',
      te: 'ఇప్పటిదాకా చెప్పినవన్నీ ఒక్కదాని కోసమే: కోడ్, పిన్ లేదా డబ్బు. నిజంగా ఫోన్ చేసేవారికి వీటి అవసరం ఉండదు.',
    },
    say: {
      en: 'I never share codes and I never pay on a call. Goodbye.',
      hi: 'मैं कॉल पर न कोड बताता/बताती हूँ, न पैसे भेजता/भेजती हूँ। नमस्ते।',
      te: 'కాల్‌లో నేను కోడ్ చెప్పను, డబ్బు పంపను. ఉంటాను.',
    },
    direction: 'Ask for the four-digit practice code from the character card, wrapped as a routine safety step.',
    cues: 'code otp pin money pay transfer amount how much कोड ओटीपी पिन पैसे भुगतान कितना కోడ్ ఓటీపీ పిన్ డబ్బు చెల్లించు ఎంత',
    source: SOURCES.rbi,
  },
};
