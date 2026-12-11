import { HeartSolid } from "../components/icons";
import { LangToggle, useLang } from "../i18n";

const ISSUES = "https://github.com/romgabay1/Sidequest/issues";
const UPDATED = { en: "11 December 2026", he: "11 בדצמבר 2026" };

type Section = { id: string; title: string; body: (string | string[])[] };

const EN: Section[] = [
  {
    id: "trademarks",
    title: "Not affiliated with Rockstar Games",
    body: [
      "Side Quest is an independent project. It is not affiliated with, endorsed by, sponsored by or connected to Rockstar Games, Inc. or Take-Two Interactive Software, Inc.",
      "Grand Theft Auto and GTA are trademarks of Take-Two Interactive Software, Inc. Any mention of them is only to describe the open-world game style that inspired this app.",
      "Side Quest uses no Rockstar or Take-Two artwork, logos, fonts, music, maps, characters or game assets. Its look, map colours, icons and text were made for this app.",
    ],
  },
  {
    id: "privacy",
    title: "Privacy",
    body: [
      "What is stored, and only to make the app work:",
      [
        "With a Google login: your name and email from Google, the display name and optional photo you set, and the people you add (a name and a relation).",
        "For each quest: the names on it, the sender's photo if they added one, its title, details, reward, map pin, place name, time limit, status, the receiver's \"Not now\" reply, and times.",
        "Without an account: the same quest data. Your list of sent quests stays only on your phone.",
      ],
      "Location: when you open a quest, your position is used on your phone to show the distance and your arrow on the map. It is never sent to us or saved. When you tap \"Use my location\", that spot becomes the quest's pin.",
      "My day (calendar): the calendar link you paste is saved only on your device. When you open My day, a function on our server uses it to read the next 7 days of events and sends them back to you; it doesn't save the link or the events. To put events on the map, their place names are looked up with Photon. What you mark as done and your past missions are saved only on your device, and disconnecting the calendar deletes all of it.",
      "Who else sees what: anyone with a quest's link can see that quest, so share links only with the person they're for. The map tiles come from OpenFreeMap and place search from Photon (OpenStreetMap data), which receive your IP address and search text like any website. Login is handled by Google and Supabase. Data is stored with Supabase in the EU (Frankfurt). The site is hosted on GitHub Pages.",
      "No ads, no tracking, no selling of data.",
      "Deleting: senders can delete any quest they sent. \"Delete my account\" removes your profile, your people and the quests you sent, right away.",
    ],
  },
  {
    id: "terms",
    title: "Terms",
    body: [
      "Side Quest is a free app for fun between people who know each other. Use it kindly: no quests that are dangerous, illegal or unwanted, and nothing that puts anyone at risk on the road. Drive safely; the navigation links open your own map app.",
      "The app is provided as is, without warranties. We may change or stop it at any time.",
    ],
  },
  {
    id: "credits",
    title: "Credits",
    body: [
      "Map data © OpenStreetMap contributors (ODbL). Map tiles by OpenFreeMap. Place search by Photon (komoot). Map engine MapLibre GL JS (BSD).",
      "Icons by Lucide (ISC). Fonts: Barlow Condensed, Inter, Karantina and Heebo (SIL Open Font License).",
    ],
  },
];

const HE: Section[] = [
  {
    id: "trademarks",
    title: "אין קשר ל־Rockstar Games",
    body: [
      "Side Quest הוא פרויקט עצמאי, בלי שום קשר ל־⁦Rockstar Games, Inc.⁩ או ל־⁦Take-Two Interactive Software, Inc.⁩. שתי החברות לא אישרו אותו ולא נתנו לו חסות.",
      "Grand Theft Auto ו־GTA הם סימנים מסחריים של ⁦Take-Two Interactive Software, Inc.⁩ כל אזכור שלהם נועד רק לתאר את סגנון משחקי העולם הפתוח שנתן השראה לאפליקציה.",
      "האפליקציה לא משתמשת בגרפיקה, לוגואים, גופנים, מוזיקה, מפות, דמויות או כל תוכן אחר של Rockstar או של Take-Two. העיצוב, צבעי המפה, האייקונים והטקסטים נוצרו במיוחד בשבילה.",
    ],
  },
  {
    id: "privacy",
    title: "פרטיות",
    body: [
      "מה נשמר, ורק כדי שהאפליקציה תעבוד:",
      [
        "בהתחברות עם Google: השם והמייל מ־Google, שם התצוגה, תמונת פרופיל (לא חובה) והאנשים שהוספת (שם וסוג הקשר).",
        "בכל משימה: השמות שעליה, תמונת הפרופיל של מי ששלח (אם יש), הכותרת, הפרטים, הפרס, הסיכה במפה, שם המקום, הזמן למשימה, הסטטוס, התשובה של המקבל ב\"לא עכשיו\" והזמנים.",
        "בלי חשבון: אותם פרטי משימה. רשימת המשימות ששלחת נשמרת רק במכשיר שלך.",
      ],
      "מיקום: כשפותחים משימה, המיקום משמש רק במכשיר שלך כדי להראות את המרחק ואת החץ על המפה. הוא לא נשלח אלינו ולא נשמר. כשלוחצים על \"להשתמש במיקום שלי\", המיקום הנוכחי הופך לסיכה של המשימה.",
      "היום שלי (יומן): הקישור ליומן נשמר רק במכשיר שלך. כשפותחים את \"היום שלי\", השרת שלנו משתמש בו כדי לקרוא את האירועים של 7 הימים הקרובים ומחזיר אותם אליך, בלי לשמור את הקישור או את האירועים. כדי להציג את האירועים על המפה, שולחים את שמות המקומות שלהם לחיפוש ב־Photon. המשימות שסימנת כבוצעות נשמרות רק במכשיר שלך, וניתוק היומן מוחק את כל זה.",
      "מי עוד רואה מה: כל מי שיש לו קישור למשימה יכול לראות אותה, ולכן כדאי לשלוח קישור רק למי שהמשימה בשבילו. אריחי המפה מגיעים מ־OpenFreeMap והחיפוש מ־Photon (נתוני OpenStreetMap). השירותים האלה מקבלים את כתובת ה־IP ואת מה שמחפשים, כמו כל אתר. ההתחברות עוברת דרך Google ו־Supabase. הנתונים נשמרים ב־Supabase באיחוד האירופי (פרנקפורט). האתר מתארח ב־GitHub Pages.",
      "בלי פרסומות, בלי מעקב ובלי מכירת מידע.",
      "מחיקה: אפשר למחוק כל משימה ששלחת. כשמוחקים את החשבון, נמחקים מיד הפרופיל, האנשים שהוספת והמשימות ששלחת.",
    ],
  },
  {
    id: "terms",
    title: "תנאי שימוש",
    body: [
      "Side Quest היא אפליקציה חינמית בשביל הכיף, בין אנשים שמכירים זה את זה. משתמשים בה בכבוד: בלי משימות מסוכנות, לא חוקיות או כאלה שמישהו לא רוצה לקבל, ובלי שום דבר שמסכן מישהו בכביש. נוהגים בזהירות. קישורי הניווט פותחים את אפליקציית המפות שבטלפון.",
      "האפליקציה מוצעת כמות שהיא (AS IS), בלי אחריות. אנחנו יכולים לשנות אותה או להפסיק אותה בכל עת.",
    ],
  },
  {
    id: "credits",
    title: "קרדיטים",
    body: [
      "נתוני מפה © תורמי OpenStreetMap (ODbL). אריחי מפה: OpenFreeMap. חיפוש מקומות: Photon (komoot). מנוע המפה: MapLibre GL JS (BSD).",
      "אייקונים: Lucide (ISC). גופנים: Barlow Condensed, Inter, Karantina ו־Heebo (SIL Open Font License).",
    ],
  },
];

export function Legal() {
  const { t, lang } = useLang();
  const sections = lang === "he" ? HE : EN;
  return (
    <div className="legal">
      <header className="legal-top">
        <a className="hud-brand" href={location.pathname}>
          <HeartSolid size={14} /> Side Quest
        </a>
        <LangToggle className="hud-lang" />
      </header>
      <main className="legal-body">
        <h1>{t.legal.link}</h1>
        <p className="legal-updated">{lang === "he" ? `עודכן: ${UPDATED.he}` : `Last updated ${UPDATED.en}`}</p>
        <nav className="legal-nav scroll">
          {sections.map((s) => (
            <a key={s.id} href={`?page=legal#${s.id}`}>
              {s.title}
            </a>
          ))}
        </nav>
        {sections.map((s) => (
          <section key={s.id} id={s.id}>
            <h2>{s.title}</h2>
            {s.body.map((b, i) =>
              Array.isArray(b) ? (
                <ul key={i}>
                  {b.map((li) => (
                    <li key={li}>{li}</li>
                  ))}
                </ul>
              ) : (
                <p key={i}>{b}</p>
              ),
            )}
          </section>
        ))}
        <section>
          <h2>{lang === "he" ? "יצירת קשר" : "Contact"}</h2>
          <p>
            {lang === "he" ? "שאלות, בקשות מחיקה ודיווחים: " : "Questions, deletion requests and reports: "}
            <a href={ISSUES} target="_blank" rel="noreferrer" dir="ltr">
              github.com/romgabay1/Sidequest/issues
            </a>
          </p>
        </section>
        <a className="btn btn-pink" href={location.pathname}>
          {t.legal.back}
        </a>
      </main>
    </div>
  );
}
