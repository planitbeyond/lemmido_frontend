"use client";

// Helper management in the admin dashboard: the list, adding a helper (they're emailed
// an invite), and editing, deactivating or deleting one. The backend routes are
// /admin/helpers (lemmido_backend apps/api/src/routes/admin-helpers.ts).

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AdminAlert } from "../../lib/admin-api";
import { HELPER_SKILLS, skillLabel } from "../staff/helper-skills";
import { staffApi } from "../staff/staff-api";
import { AdminShell, formatWhen, NoticeBar, Pill, useAdminData, type Notice } from "./admin-shared";
import base from "../dashboard/dashboard.module.css";
import styles from "./admin.module.css";
import own from "./admin-helpers.module.css";

// One helper from GET /admin/helpers
type AdminHelper = {
    id: string;
    name: string;
    email: string;
    phoneNumber: string | null;
    image: string | null;
    deactivatedAt: string | null;
    createdAt: string;
    age: number | null;
    upcomingJobs: number;
    // Also signed up as a customer: deleting them only removes the helper role
    customerAccount: boolean;
    profile: {
        cognitoUsername: string | null;
        title: string;
        dateOfBirth: string | null;
        experienceYears: number | null;
        location: string | null;
        about: string | null;
        skills: string[];
        languages: string[];
        idVerified: boolean;
        policeVerified: boolean;
    } | null;
};

const HELPERS_HREF = "/admin/helpers";
const helperHref = (id: string) => `${HELPERS_HREF}/${encodeURIComponent(id)}`;

// The admin frame for these pages: the bell's alert count, and a way back
function HelpersShell({ adminName, back, children }: { adminName: string; back: { href: string; label: string }; children: React.ReactNode }) {
    const alerts = useAdminData<{ alerts: AdminAlert[] }>("/alerts");
    return (
        <AdminShell adminName={adminName} alertCount={alerts.data?.alerts.length}>
            <Link href={back.href} className={styles.link}>← {back.label}</Link>
            {children}
        </AdminShell>
    );
}

function initials(name: string) {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}

function StatusPill({ helper }: { helper: AdminHelper }) {
    return helper.deactivatedAt ? <Pill tone="grey">Deactivated</Pill> : <Pill tone="green">Active</Pill>;
}

// ---- /admin/helpers: everyone, and the way to add one

export function AdminHelpers({ adminName }: { adminName: string }) {
    const { data, error } = useAdminData<{ helpers: AdminHelper[] }>("/helpers");
    const [query, setQuery] = useState("");
    const helpers = data?.helpers;
    const q = query.trim().toLowerCase();
    const shown = helpers?.filter((h) => !q || [h.name, h.email, h.phoneNumber ?? ""].some((v) => v.toLowerCase().includes(q)));
    const active = helpers?.filter((h) => !h.deactivatedAt).length;

    return (
        <HelpersShell adminName={adminName} back={{ href: "/admin", label: "Admin dashboard" }}>
            <section className={`${base.greeting} ${styles.dashboardHeading}`}>
                <div>
                    <h1>Helpers</h1>
                    {helpers && <p>{active} active · {helpers.length - active!} deactivated</p>}
                </div>
                <div className={styles.dashboardTools}>
                    <div className={styles.search} role="search" aria-label="Helpers">
                        <label htmlFor="helper-search" className={base.srOnly}>Search helpers</label>
                        <div className={styles.searchField}>
                            <input id="helper-search" type="search" placeholder="Name, email or phone" value={query} onChange={(e) => setQuery(e.target.value)}/>
                        </div>
                    </div>
                    <Link href={`${HELPERS_HREF}/new`} className={base.btnRed}>Add helper</Link>
                </div>
            </section>

            {error && <p className={`${styles.notice} ${styles.noticeBad}`} role="alert">{error}</p>}
            <section className={base.card} aria-labelledby="helpers-heading">
                <div className={base.cardHead}>
                    <h2 id="helpers-heading" className={base.cardTitle}>All helpers</h2>
                    {shown && <span className={base.count}>{shown.length}</span>}
                </div>
                {!helpers && !error && <p className={base.muted} role="status">Loading helpers…</p>}
                {helpers?.length === 0 && <p className={base.muted}>No helpers yet. Add one to send them an invite.</p>}
                {helpers && helpers.length > 0 && shown?.length === 0 && <p className={base.muted}>No helper matches your search.</p>}
                {shown && shown.length > 0 && (
                    <ul className={own.list}>
                        {shown.map((h) => (
                            <li key={h.id}>
                                <Link href={helperHref(h.id)} className={own.row}>
                                    <span className={own.avatar} aria-hidden="true">{initials(h.name)}</span>
                                    <span className={own.rowMain}>
                                        <span className={own.rowTitle}>{h.name}</span>
                                        <span className={own.rowMeta}>{[h.email, h.phoneNumber].filter(Boolean).join(" · ")}</span>
                                        {h.profile?.skills.length ? (
                                            <span className={own.tags}>
                                                {h.profile.skills.map((s) => <span key={s} className={own.tag}>{skillLabel(s)}</span>)}
                                            </span>
                                        ) : null}
                                    </span>
                                    <span className={own.rowSide}>
                                        <StatusPill helper={h}/>
                                        {h.upcomingJobs > 0 && (
                                            <span className={own.rowMeta}>{h.upcomingJobs} upcoming job{h.upcomingJobs === 1 ? "" : "s"}</span>
                                        )}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </HelpersShell>
    );
}

// ---- /admin/helpers/new

export function NewHelper({ adminName }: { adminName: string }) {
    const router = useRouter();
    const [notice, setNotice] = useState<Notice | null>(null);
    const [busy, setBusy] = useState(false);

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setNotice(null);
        setBusy(true);
        const res = await staffApi<{ helper: AdminHelper }>("/admin/helpers", {
            method: "POST",
            body: { name: text(form, "name"), email: text(form, "email"), phone_number: text(form, "phone_number"), ...profileBody(form) },
        });
        if (res.error) {
            setNotice({ tone: "bad", text: res.error });
            setBusy(false);
            window.scrollTo({ top: 0, behavior: "smooth" });
            return;
        }
        router.push(`${helperHref(res.data!.helper.id)}?invited=1`);
    }

    return (
        <HelpersShell adminName={adminName} back={{ href: HELPERS_HREF, label: "Helpers" }}>
            <section className={base.greeting}>
                <div>
                    <h1>Add helper</h1>
                    <p>They&apos;ll get an email with a temporary password, then sign in at /helper/login and choose their own.</p>
                </div>
            </section>
            <NoticeBar notice={notice}/>
            <form className={own.stack} onSubmit={handleSubmit}>
                <section className={base.card} aria-labelledby="login-heading">
                    <h2 id="login-heading" className={base.cardTitle}>Login</h2>
                    <div className={own.grid}>
                        <TextField label="Full name" name="name" required maxLength={150} autoComplete="off"/>
                        <TextField label="Email" name="email" type="email" required autoComplete="off" hint="They sign in with it; the invite is sent here"/>
                        <PhoneField hint="Needed when a job runs over"/>
                    </div>
                </section>
                <ProfileCard/>
                <div className={styles.actions}>
                    <button type="submit" className={base.btnRed} disabled={busy}>{busy ? "Adding…" : "Add helper and send invite"}</button>
                </div>
            </form>
        </HelpersShell>
    );
}

// ---- /admin/helpers/[id]

export function EditHelper({ adminName, helperId, invited }: { adminName: string; helperId: string; invited: boolean }) {
    const router = useRouter();
    const [helper, setHelper] = useState<AdminHelper | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(invited ? { tone: "ok", text: "Helper added. The invite email is on its way." } : null);
    const [busy, setBusy] = useState(false);
    // Which risky action is waiting for a yes
    const [asking, setAsking] = useState<"deactivate" | "delete" | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        staffApi<{ helper: AdminHelper }>(`/admin/helpers/${encodeURIComponent(helperId)}`, { signal: controller.signal }).then((res) => {
            if (controller.signal.aborted) return;
            if (res.error) setLoadError(res.error);
            else setHelper(res.data!.helper);
        });
        return () => controller.abort();
    }, [helperId]);

    const fail = (message: string) => {
        setNotice({ tone: "bad", text: message });
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    // Saving (PATCH) or an account action (POST /resend-invite, /deactivate, /reactivate)
    async function run(path: string, body: unknown, done: string) {
        setNotice(null);
        setAsking(null);
        setBusy(true);
        const res = await staffApi<{ helper?: AdminHelper }>(`/admin/helpers/${encodeURIComponent(helperId)}${path}`, { method: path ? "POST" : "PATCH", body });
        setBusy(false);
        if (res.error) return fail(res.error);
        if (res.data?.helper) setHelper(res.data.helper);
        setNotice({ tone: "ok", text: done });
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    // Removes the helper role; their whole account too when they aren't also a customer
    async function remove() {
        setNotice(null);
        setAsking(null);
        setBusy(true);
        const res = await staffApi<{ result: "customer" | "deleted" }>(`/admin/helpers/${encodeURIComponent(helperId)}`, { method: "DELETE" });
        if (res.error) {
            setBusy(false);
            return fail(res.error);
        }
        router.push(HELPERS_HREF);
        router.refresh();
    }

    function handleSave(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run("", { name: text(form, "name"), phone_number: text(form, "phone_number"), ...profileBody(form) }, "Saved.");
    }

    const back = { href: HELPERS_HREF, label: "Helpers" };
    if (!helper) {
        return (
            <HelpersShell adminName={adminName} back={back}>
                {loadError ? <p className={`${styles.notice} ${styles.noticeBad}`} role="alert">{loadError}</p> : <p className={base.muted} role="status">Loading the helper…</p>}
            </HelpersShell>
        );
    }

    return (
        <HelpersShell adminName={adminName} back={back}>
            <section className={base.greeting}>
                <div className={own.identity}>
                    <span className={`${own.avatar} ${own.avatarLarge}`} aria-hidden="true">{initials(helper.name)}</span>
                    <div>
                        <h1>{helper.name}</h1>
                        <p>
                            {helper.profile?.title ?? "Professional Helper"}
                            {helper.deactivatedAt && ` · deactivated ${formatWhen(helper.deactivatedAt)}`}
                        </p>
                    </div>
                </div>
                <StatusPill helper={helper}/>
            </section>
            <NoticeBar notice={notice}/>

            {/* Keyed by the saved helper, so the fields show what the server kept */}
            <form key={JSON.stringify(helper)} className={own.stack} onSubmit={handleSave}>
                <section className={base.card} aria-labelledby="login-heading">
                    <h2 id="login-heading" className={base.cardTitle}>Login</h2>
                    <div className={own.grid}>
                        <TextField label="Full name" name="name" required maxLength={150} defaultValue={helper.name}/>
                        <TextField label="Email" name="email_readonly" readOnly defaultValue={helper.email} hint="Can't be changed here"/>
                        <PhoneField defaultValue={helper.phoneNumber ?? ""}/>
                    </div>
                </section>
                <ProfileCard helper={helper}/>
                <div className={styles.actions}>
                    <button type="submit" className={base.btnRed} disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
                </div>
            </form>

            <section className={base.card} aria-labelledby="account-heading">
                <div className={base.cardHead}>
                    <h2 id="account-heading" className={base.cardTitle}>Account</h2>
                    <span className={base.muted}>
                        {helper.upcomingJobs > 0 ? `${helper.upcomingJobs} upcoming job${helper.upcomingJobs === 1 ? "" : "s"}` : "No upcoming jobs"}
                    </span>
                </div>
                {helper.upcomingJobs > 0 && !helper.deactivatedAt && (
                    <p className={base.muted}>Move their upcoming jobs to another helper before deactivating.</p>
                )}
                <div className={styles.actions}>
                    {!helper.deactivatedAt && helper.profile?.cognitoUsername && (
                        <button type="button" className={base.btnOutline} disabled={busy} onClick={() => run("/resend-invite", {}, "Invite sent again with a new temporary password.")}>
                            Resend invite
                        </button>
                    )}
                    {helper.deactivatedAt ? (
                        <button type="button" className={base.btnOutline} disabled={busy} onClick={() => run("/reactivate", {}, "Reactivated. They can sign in again.")}>
                            Reactivate
                        </button>
                    ) : (
                        <button type="button" className={base.btnOutline} disabled={busy} onClick={() => setAsking("deactivate")}>Deactivate</button>
                    )}
                    <button type="button" className={`${base.btnOutline} ${own.danger}`} disabled={busy} onClick={() => setAsking("delete")}>
                        {helper.customerAccount ? "Remove helper role" : "Delete helper"}
                    </button>
                </div>

                {asking && (
                    <div className={own.ask} role="alertdialog" aria-labelledby="ask-text">
                        <p id="ask-text">
                            {asking === "deactivate"
                                ? `Deactivate ${helper.name}? They won't be able to sign in or be given new jobs.`
                                : helper.customerAccount
                                    ? `Remove ${helper.name} as a helper? Their customer account stays: they can still sign in and book.`
                                    : `Delete ${helper.name}? Their helper account and login are removed for good.`}
                        </p>
                        <div className={styles.actions}>
                            <button
                                type="button"
                                className={`${base.btnRed} ${own.dangerSolid}`}
                                disabled={busy}
                                onClick={() => (asking === "deactivate" ? run("/deactivate", {}, "Deactivated. They can no longer sign in.") : remove())}
                            >
                                {asking === "deactivate" ? "Yes, deactivate" : helper.customerAccount ? "Yes, remove" : "Yes, delete"}
                            </button>
                            <button type="button" className={base.btnOutline} onClick={() => setAsking(null)}>Cancel</button>
                        </div>
                    </div>
                )}

                <p className={base.muted}>
                    {helper.customerAccount
                        ? "They also have a customer account, so removing them keeps their login and bookings as a customer."
                        : "Deleting removes their login too. Helpers with past jobs can only be deactivated."}
                </p>
            </section>
        </HelpersShell>
    );
}

// ---- The profile half of both forms

function ProfileCard({ helper }: { helper?: AdminHelper }) {
    const p = helper?.profile;
    return (
        <section className={base.card} aria-labelledby="profile-heading">
            <h2 id="profile-heading" className={base.cardTitle}>Profile</h2>
            <p className={base.muted}>What the helper sees on their dashboard.</p>
            <div className={own.grid}>
                <TextField label="Title" name="title" maxLength={80} defaultValue={p?.title ?? "Professional Helper"}/>
                <TextField label="Location" name="location" maxLength={120} placeholder="Thiruvalla, Kerala" defaultValue={p?.location ?? ""}/>
                <TextField label="Date of birth" name="date_of_birth" type="date" max={today()} defaultValue={p?.dateOfBirth ?? ""} hint="Their age is shown, not the date"/>
                <TextField label="Experience (years)" name="experience_years" type="number" min={0} max={80} defaultValue={p?.experienceYears ?? ""}/>
                <TextField label="Languages" name="languages" placeholder="Malayalam, English, Hindi" defaultValue={p?.languages.join(", ") ?? ""} hint="Separate with commas" wide/>
                <label className={`${styles.field} ${own.wide}`}>
                    <span>About</span>
                    <textarea name="about" rows={4} maxLength={4000} defaultValue={p?.about ?? ""} placeholder="Their experience, what they're good at, how they work with families…"/>
                </label>
                <fieldset className={`${own.fieldset} ${own.wide}`}>
                    <legend>Skills &amp; services</legend>
                    <div className={own.checks}>
                        {HELPER_SKILLS.map((s) => (
                            <label key={s.value} className={own.check}>
                                <input type="checkbox" name="skills" value={s.value} defaultChecked={p?.skills.includes(s.value)}/>
                                {s.label}
                            </label>
                        ))}
                    </div>
                </fieldset>
                <fieldset className={`${own.fieldset} ${own.wide}`}>
                    <legend>Verification</legend>
                    <div className={own.checks}>
                        <label className={own.check}>
                            <input type="checkbox" name="id_verified" defaultChecked={p?.idVerified}/> ID verified
                        </label>
                        <label className={own.check}>
                            <input type="checkbox" name="police_verified" defaultChecked={p?.policeVerified}/> Police check done
                        </label>
                    </div>
                </fieldset>
            </div>
        </section>
    );
}

function PhoneField({ hint, defaultValue }: { hint?: string; defaultValue?: string }) {
    return (
        <TextField
            label="Phone"
            name="phone_number"
            type="tel"
            required
            pattern="\+[1-9][0-9]{6,14}"
            title="International format, e.g. +919876543210"
            placeholder="+919876543210"
            defaultValue={defaultValue}
            hint={hint}
        />
    );
}

function TextField({ label, hint, wide, ...input }: { label: string; hint?: string; wide?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
    return (
        <label className={`${styles.field} ${wide ? own.wide : ""}`}>
            <span>{label}</span>
            <input {...input}/>
            {hint && <small className={own.hint}>{hint}</small>}
        </label>
    );
}

function text(form: FormData, name: string) {
    return String(form.get(name) ?? "").trim();
}

// The profile fields as the API takes them; blanks clear a field
function profileBody(form: FormData) {
    const experience = text(form, "experience_years");
    return {
        title: text(form, "title") || "Professional Helper",
        location: text(form, "location") || null,
        date_of_birth: text(form, "date_of_birth") || null,
        experience_years: experience === "" ? null : Number(experience),
        about: text(form, "about") || null,
        languages: text(form, "languages").split(",").map((l) => l.trim()).filter(Boolean),
        skills: form.getAll("skills").map(String),
        id_verified: form.get("id_verified") === "on",
        police_verified: form.get("police_verified") === "on",
    };
}

function today() {
    return new Date().toISOString().slice(0, 10);
}
