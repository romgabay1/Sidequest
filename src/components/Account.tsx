import { useState } from "react";
import { Link2, LogOut, Plus, Trash2, X } from "lucide-react";
import { useAuth, type Person } from "../lib/auth";
import { LangToggle, RELATIONS, useLang, type Relation } from "../i18n";
import { Avatar } from "./QuestCard";
import { LIMITS, shrinkPhoto } from "../lib/quest";
import { useEscape } from "../lib/useEscape";

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function LoginSheet({ onClose, returnTo }: { onClose: () => void; returnTo?: string }) {
  const { t } = useLang();
  const { available, signIn } = useAuth();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEscape(onClose);

  async function go() {
    setErr("");
    if (!available) return setErr(t.a.notConfigured);
    setBusy(true);
    try {
      await signIn(returnTo);
    } catch {
      setErr(t.a.loginFailed);
      setBusy(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t.a.login} onClick={(e) => e.stopPropagation()}>
        <p className="eyebrow">Side Quest</p>
        <h2 className="sheet-title">{t.a.loginTitle}</h2>
        <p className="sheet-body">{t.a.loginBody}</p>
        <button className="btn btn-google" onClick={go} disabled={busy}>
          <GoogleMark /> {t.a.google}
        </button>
        {err && <p className="form-err">{err}</p>}
        <button className="btn btn-ghost sheet-close" onClick={onClose}>
          {t.a.guest}
        </button>
      </div>
    </div>
  );
}

/** Name + relation form for adding someone to "my people". */
export function AddPerson({ onAdded, autoFocus }: { onAdded?: (p: Person) => void; autoFocus?: boolean }) {
  const { t } = useLang();
  const { addPerson } = useAuth();
  const [name, setName] = useState("");
  const [rel, setRel] = useState<Relation>("partner");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const p = await addPerson(name, rel);
      setName("");
      onAdded?.(p);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="add-person">
      <div className="add-row">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
          maxLength={LIMITS.name}
          placeholder={t.c.personName}
          aria-label={t.c.personName}
          autoFocus={autoFocus}
          dir="auto"
        />
        <button type="button" className="btn btn-pink" onClick={submit} disabled={busy || !name.trim()}>
          <Plus size={18} /> {t.c.add}
        </button>
      </div>
      <div className="chips" role="radiogroup" aria-label={t.c.relation}>
        {RELATIONS.map((r) => (
          <button type="button" key={r} role="radio" aria-checked={rel === r} className={`chip chip-sm ${rel === r ? "on" : ""}`} onClick={() => setRel(r)}>
            {t.rel[r]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AccountSheet({ onClose, onLegal }: { onClose: () => void; onLegal: () => void }) {
  const { t } = useLang();
  const { profile, people, saveProfile, removePerson, signOut, deleteAccount } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [avatar, setAvatar] = useState<string | null>(profile?.avatar ?? null);
  const [saved, setSaved] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [err, setErr] = useState("");
  useEscape(onClose);
  const dirty = name.trim() !== (profile?.display_name ?? "") || avatar !== (profile?.avatar ?? null);

  async function save() {
    if (!name.trim()) return;
    try {
      await saveProfile({ display_name: name, avatar });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch {
      setErr(t.v.updateFailed);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={t.a.account} onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <h2>{t.a.account}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t.close}>
            <X size={20} />
          </button>
        </header>

        <div className="field">
          <span className="label">{t.a.displayName}</span>
          <div className="photo-row">
            <label className="avatar-pick" aria-label={t.c.choosePhoto}>
              <Avatar name={name || "?"} src={avatar} size={46} />
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setAvatar(await shrinkPhoto(f, 128, 0.75).catch(() => avatar));
                }}
              />
            </label>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.name} dir="auto" aria-label={t.a.displayName} />
          </div>
          <div className="row-actions">
            {avatar && (
              <button type="button" className="link-btn" onClick={() => setAvatar(null)}>
                {t.c.removePhoto}
              </button>
            )}
            <button type="button" className="btn btn-pink" disabled={!dirty && !saved} onClick={save}>
              {saved ? t.saved : t.save}
            </button>
          </div>
          {err && <p className="form-err">{err}</p>}
        </div>

        <div className="field">
          <span className="label">{t.a.people}</span>
          {people.length === 0 && <p className="empty">{t.a.noPeopleYet}</p>}
          <ul className="people-list">
            {people.map((p) => (
              <li key={p.id}>
                <Avatar name={p.name} size={34} />
                <span className="people-main">
                  <b><bdi>{p.name}</bdi></b>
                  <span>
                    {t.rel[p.relation]}
                    {p.linked_user_id && (
                      <>
                        {" · "}
                        <Link2 size={13} aria-hidden /> {t.a.inApp}
                      </>
                    )}
                  </span>
                </span>
                <button className="icon-btn" onClick={() => removePerson(p.id)} aria-label={`${t.remove}: ${p.name}`}>
                  <Trash2 size={17} />
                </button>
              </li>
            ))}
          </ul>
          <AddPerson />
        </div>

        <div className="drawer-foot">
          <LangToggle className="btn btn-ghost" />
          <button className="btn btn-ghost" onClick={signOut}>
            <LogOut size={17} /> {t.a.signOut}
          </button>
          <button className="link-btn" onClick={onLegal}>
            {t.legal.link}
          </button>
          {confirmDel ? (
            <div className="danger-box">
              <p>{t.a.deleteConfirm}</p>
              <div className="row-actions">
                <button className="btn btn-ghost" onClick={() => setConfirmDel(false)}>
                  {t.cancel}
                </button>
                <button className="btn btn-danger" onClick={() => deleteAccount().catch(() => setErr(t.v.updateFailed))}>
                  {t.a.deleteYes}
                </button>
              </div>
            </div>
          ) : (
            <button className="link-btn danger" onClick={() => setConfirmDel(true)}>
              {t.a.deleteAccount}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
