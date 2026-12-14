"use client";
import { useState } from "react";
import type { HomeFlag, HomePatient, Lang } from "@/lib/home";
import { notify } from "./toast";
import { detectSticker, loadImage } from "./woundTools";
import { send, usePoll } from "./usePoll";

interface HS {
  patient: HomePatient;
  flag: HomeFlag;
  wound: string;
}

/** Patient-facing text in the patient's language. Translations should be checked by a native speaker before use. */
const T: Record<Lang, Record<string, string>> = {
  en: {
    hello: "Hello",
    intro: "Please answer today's questions after your operation. It takes one minute.",
    confusion: "Is the patient newly confused, or behaving differently?",
    urine: "How many hours since you last passed urine?",
    skin: "Is the skin mottled, ashen or blue?",
    redness: "Is there redness spreading from the wound?",
    swelling: "Is the wound swollen?",
    pain: "Is the wound more painful or tender?",
    warmth: "Does the wound feel warm?",
    pus: "Is there pus or cloudy fluid from the wound?",
    opening: "Has the wound opened?",
    yes: "Yes",
    no: "No",
    send: "Send answers",
    photo: "Wound photo (one a day)",
    sticker: "Place the printed sticker (colour patches and cm ruler) next to the wound, then take the photo.",
    consent: "I agree that this photo may be used, without my name, to train a future wound-checking tool.",
    upload: "Upload photo",
    retake: "Sticker not found. Please retake the photo with the sticker next to the wound.",
    thanks: "Thank you. The hospital team will review your answers.",
    visit: "Please come to the hospital today.",
    now: "Please go to the emergency department now or call 108.",
  },
  hi: {
    hello: "नमस्ते",
    intro: "कृपया ऑपरेशन के बाद आज के सवालों के जवाब दें। इसमें एक मिनट लगता है।",
    confusion: "क्या मरीज़ को नई उलझन है, या वह अलग तरह से व्यवहार कर रहा है?",
    urine: "आख़िरी बार पेशाब किए कितने घंटे हुए?",
    skin: "क्या त्वचा पर धब्बे हैं, या वह राख जैसी या नीली दिख रही है?",
    redness: "क्या घाव से लालिमा फैल रही है?",
    swelling: "क्या घाव में सूजन है?",
    pain: "क्या घाव में दर्द या छूने पर दर्द बढ़ गया है?",
    warmth: "क्या घाव गरम लगता है?",
    pus: "क्या घाव से मवाद या धुंधला पानी निकल रहा है?",
    opening: "क्या घाव खुल गया है?",
    yes: "हाँ",
    no: "नहीं",
    send: "जवाब भेजें",
    photo: "घाव की फ़ोटो (दिन में एक)",
    sticker: "छपा हुआ स्टिकर (रंग के खाने और सेमी स्केल) घाव के पास रखें, फिर फ़ोटो लें।",
    consent: "मैं सहमत हूँ कि यह फ़ोटो, मेरे नाम के बिना, भविष्य के घाव-जाँच टूल को सिखाने में इस्तेमाल हो सकती है।",
    upload: "फ़ोटो भेजें",
    retake: "स्टिकर नहीं मिला। कृपया स्टिकर को घाव के पास रखकर फिर से फ़ोटो लें।",
    thanks: "धन्यवाद। अस्पताल की टीम आपके जवाब देखेगी।",
    visit: "कृपया आज ही अस्पताल आएँ।",
    now: "कृपया अभी आपातकालीन विभाग जाएँ या 108 पर कॉल करें।",
  },
  mr: {
    hello: "नमस्कार",
    intro: "कृपया शस्त्रक्रियेनंतरच्या आजच्या प्रश्नांची उत्तरे द्या. याला एक मिनिट लागतो.",
    confusion: "रुग्णाला नव्याने गोंधळ होत आहे का, किंवा तो वेगळे वागत आहे का?",
    urine: "शेवटची लघवी होऊन किती तास झाले?",
    skin: "त्वचेवर डाग आहेत का, किंवा ती राखाडी किंवा निळी दिसते का?",
    redness: "जखमेपासून लालसरपणा पसरत आहे का?",
    swelling: "जखमेला सूज आहे का?",
    pain: "जखमेत वेदना किंवा स्पर्शाने दुखणे वाढले आहे का?",
    warmth: "जखम गरम लागते का?",
    pus: "जखमेतून पू किंवा गढूळ पाणी येत आहे का?",
    opening: "जखम उघडली आहे का?",
    yes: "होय",
    no: "नाही",
    send: "उत्तरे पाठवा",
    photo: "जखमेचा फोटो (दिवसातून एक)",
    sticker: "छापलेला स्टिकर (रंगांचे चौकोन आणि सेमी पट्टी) जखमेजवळ ठेवा, मग फोटो काढा.",
    consent: "हा फोटो, माझ्या नावाशिवाय, भविष्यातील जखम-तपासणी साधन शिकवण्यासाठी वापरला जाऊ शकतो, याला माझी संमती आहे.",
    upload: "फोटो पाठवा",
    retake: "स्टिकर सापडला नाही. कृपया स्टिकर जखमेजवळ ठेवून पुन्हा फोटो काढा.",
    thanks: "धन्यवाद. रुग्णालयाची टीम तुमची उत्तरे पाहील.",
    visit: "कृपया आजच रुग्णालयात या.",
    now: "कृपया आत्ताच आपत्कालीन विभागात जा किंवा 108 वर कॉल करा.",
  },
};

const YESNO = ["confusion", "redness", "swelling", "pain", "warmth", "pus", "opening"] as const;

export function HomePatientPage({ id }: { id: string }) {
  const { data, reload } = usePoll<HS>(`/api/home/${id}`, 15000);
  const [lang, setLang] = useState<Lang | null>(null);
  const [ans, setAns] = useState<Record<string, boolean>>({});
  const [hours, setHours] = useState("");
  const [skin, setSkin] = useState(false);
  const [consent, setConsent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!data) return <p className="text-ink-2">Loading…</p>;
  const L = lang ?? data.patient.language;
  const t = T[L];

  const submit = async () => {
    const r: HS = await send(`/api/home/${id}/answers`, "POST", { ...Object.fromEntries(YESNO.map((k) => [k, !!ans[k]])), hoursSinceUrine: hours, skin: skin ? "mottled" : "normal" });
    setMsg(r.flag === "come-now" ? t.now : r.flag === "visit-today" ? t.visit : t.thanks);
    reload();
  };
  const upload = async (file: File) => {
    const url = await new Promise<string>((res) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.readAsDataURL(file);
    });
    const { canvas, data: img } = await loadImage(url);
    if (!detectSticker(img).ok) {
      notify(t.retake, "bad");
      setMsg(t.retake);
      return;
    }
    await send(`/api/home/${id}/photos`, "POST", { dataUrl: canvas.toDataURL("image/jpeg", 0.85), consent });
    notify(t.thanks);
    setMsg(t.thanks);
    reload();
  };

  return (
    <div className="mx-auto max-w-md space-y-4 text-lg" lang={L}>
      <div className="flex gap-1 text-sm">
        {(["en", "hi", "mr"] as Lang[]).map((l) => (
          <button key={l} onClick={() => setLang(l)} className={`rounded-lg px-3 py-1 ${L === l ? "bg-ink text-surface" : "bg-surface-2"}`}>
            {l === "en" ? "English" : l === "hi" ? "हिन्दी" : "मराठी"}
          </button>
        ))}
      </div>
      <h1 className="text-2xl font-semibold">
        {t.hello} {data.patient.name.split(" ")[0]}
      </h1>
      <p className="text-ink-2">{t.intro}</p>
      {msg && <p className="animate-in rounded-xl bg-[var(--accent-soft)] px-4 py-3 font-semibold">{msg}</p>}
      <div className="space-y-2">
        {YESNO.map((k) => (
          <div key={k} className="rounded-2xl border border-line bg-surface p-3">
            <p className="mb-2">{t[k]}</p>
            <div className="grid grid-cols-2 gap-2">
              {[true, false].map((v) => (
                <button key={String(v)} onClick={() => setAns({ ...ans, [k]: v })} className={`rounded-xl border-2 py-2 font-semibold ${ans[k] === v ? "border-accent bg-[var(--accent-soft)]" : "border-line"}`}>
                  {v ? t.yes : t.no}
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="rounded-2xl border border-line bg-surface p-3">
          <p className="mb-2">{t.skin}</p>
          <div className="grid grid-cols-2 gap-2">
            {[true, false].map((v) => (
              <button key={String(v)} onClick={() => setSkin(v)} className={`rounded-xl border-2 py-2 font-semibold ${skin === v ? "border-accent bg-[var(--accent-soft)]" : "border-line"}`}>
                {v ? t.yes : t.no}
              </button>
            ))}
          </div>
        </div>
        <label className="block rounded-2xl border border-line bg-surface p-3">
          <span className="mb-2 block">{t.urine}</span>
          <input inputMode="numeric" value={hours} onChange={(e) => setHours(e.target.value)} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-2xl" />
        </label>
        <button onClick={submit} className="w-full rounded-2xl bg-ink py-3 font-semibold text-surface">
          {t.send}
        </button>
      </div>
      <div className="space-y-2 rounded-2xl border border-line bg-surface p-3">
        <p className="font-semibold">{t.photo}</p>
        <p className="text-base text-ink-2">{t.sticker}</p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-5 w-5" /> {t.consent}
        </label>
        <label className="block w-full cursor-pointer rounded-2xl border-2 border-dashed border-line-strong py-3 text-center font-semibold">
          📷 {t.upload}
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
      </div>
      <p className="text-xs text-ink-3">Prototype – fictional data – not for clinical use. Demo page: no login.</p>
    </div>
  );
}
