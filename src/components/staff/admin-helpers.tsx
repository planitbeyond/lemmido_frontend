"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HELPER_SKILLS, skillLabel } from "./helper-skills";
import { formatWhen, staffApi } from "./staff-api";
import styles from "./staff.module.css";

// One helper from GET /admin/helpers
export type AdminHelper = {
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

// ---- /admin/helpers: everyone, and the way to add one

export function AdminHelpers() {
    const [helpers, setHelpers] = useState<AdminHelper[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        staffApi<{ helpers: AdminHelper[] }>("/admin/helpers", { signal: controller.signal }).then((res) => {
            if (controller.signal.aborted) return;
            if (res.error) setError(res.error);
            else setHelpers(res.data!.helpers);
        });
        return () => controller.abort();
    }, []);

    return (
        <>
            <div className={styles.pageHead}>
                <h1>Helpers</h1>
                <Link href="/admin/helpers/new" className={styles.button} style={{ textDecoration: "none" }}>Add helper</Link>
            </div>
            {error && <p role="alert" className={styles.error}>{error}</p>}
            <section className={styles.card} aria-label="Helpers">
                {!helpers && !error && <p className={styles.muted}>Loading helpers…</p>}
                {helpers?.length === 0 && <p className={styles.muted}>No helpers yet. Add one to send them an invite.</p>}
                {helpers && helpers.length > 0 && (
                    <ul className={styles.rows}>
                        {helpers.map((h) => (
                            <li key={h.id}>
                                <Link href={`/admin/helpers/${h.id}`} className={styles.row}>
                                    <span className={styles.rowTitle}>{h.name}</span>
                                    <span className={h.deactivatedAt ? `${styles.badge} ${styles.badgeWarn}` : `${styles.badge} ${styles.badgeOk}`}>
                                        {h.deactivatedAt ? "Deactivated" : "Active"}
                                    </span>
                                    <span className={styles.rowMeta}>
                                        {[
                                            h.email,
                                            h.phoneNumber,
                                            h.profile?.skills.length ? h.profile.skills.map(skillLabel).join(", ") : null,
                                            h.upcomingJobs > 0 ? `${h.upcomingJobs} upcoming job${h.upcomingJobs === 1 ? "" : "s"}` : null,
                                        ].filter(Boolean).join(" · ")}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </>
    );
}

// ---- /admin/helpers/new

export function NewHelper() {
    const router = useRouter();
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setError(null);
        setBusy(true);
        const res = await staffApi<{ helper: AdminHelper }>("/admin/helpers", {
            method: "POST",
            body: {
                name: text(form, "name"),
                email: text(form, "email"),
                phone_number: text(form, "phone_number"),
                ...profileBody(form),
            },
        });
        if (res.error) {
            setError(res.error);
            setBusy(false);
            return;
        }
        router.push(`/admin/helpers/${res.data!.helper.id}?invited=1`);
    }

    return (
        <>
            <Link href="/admin/helpers" className={styles.backLink}>← Helpers</Link>
            <div className={styles.pageHead}>
                <h1>Add helper</h1>
            </div>
            <p className={styles.muted}>
                They&apos;ll get an email with a temporary password. They sign in at <strong>/helper/login</strong> with their email and choose their own password.
            </p>
            <form className={styles.card} onSubmit={handleSubmit}>
                <h2>Login</h2>
                <div className={styles.formGrid}>
                    <TextField label="Full name" name="name" required maxLength={150} autoComplete="off"/>
                    <TextField label="Email" name="email" type="email" required autoComplete="off" hint="They sign in with it; the invite is sent here"/>
                    <TextField
                        label="Phone"
                        name="phone_number"
                        type="tel"
                        required
                        pattern="\+[1-9][0-9]{6,14}"
                        title="International format, e.g. +919876543210"
                        placeholder="+919876543210"
                        hint="Needed when a job runs over"
                    />
                </div>
                <ProfileFields/>
                {error && <p role="alert" className={styles.error}>{error}</p>}
                <div className={styles.actions}>
                    <button type="submit" className={styles.button} disabled={busy}>{busy ? "Adding…" : "Add helper and send invite"}</button>
                </div>
            </form>
        </>
    );
}

// ---- /admin/helpers/[id]

export function EditHelper({ helperId, invited }: { helperId: string; invited: boolean }) {
    const router = useRouter();
    const [helper, setHelper] = useState<AdminHelper | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(invited ? "Helper added. The invite email is on its way." : null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        staffApi<{ helper: AdminHelper }>(`/admin/helpers/${encodeURIComponent(helperId)}`, { signal: controller.signal }).then((res) => {
            if (controller.signal.aborted) return;
            if (res.error) setError(res.error);
            else setHelper(res.data!.helper);
        });
        return () => controller.abort();
    }, [helperId]);

    async function run(path: string, body: unknown, done: string) {
        setError(null);
        setNotice(null);
        setBusy(true);
        const res = await staffApi<{ helper?: AdminHelper }>(`/admin/helpers/${encodeURIComponent(helperId)}${path}`, {
            method: path ? "POST" : "PATCH",
            body,
        });
        setBusy(false);
        if (res.error) return setError(res.error);
        if (res.data?.helper) setHelper(res.data.helper);
        setNotice(done);
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    // Removes the helper role; their whole account too when they aren't also a customer
    async function handleDelete(helper: AdminHelper) {
        const question = helper.customerAccount
            ? `Remove ${helper.name} as a helper? They also have a customer account, which stays: they can still sign in and book.`
            : `Delete ${helper.name}? Their helper account and login are removed for good.`;
        if (!window.confirm(question)) return;
        setError(null);
        setNotice(null);
        setBusy(true);
        const res = await staffApi<{ result: "customer" | "deleted" }>(`/admin/helpers/${encodeURIComponent(helperId)}`, { method: "DELETE" });
        if (res.error) {
            setBusy(false);
            setError(res.error);
            window.scrollTo({ top: 0, behavior: "smooth" });
            return;
        }
        router.push("/admin/helpers");
        router.refresh();
    }

    function handleSave(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run("", { name: text(form, "name"), phone_number: text(form, "phone_number"), ...profileBody(form) }, "Saved.");
    }

    if (!helper) {
        return (
            <>
                <Link href="/admin/helpers" className={styles.backLink}>← Helpers</Link>
                {error ? <p role="alert" className={styles.error}>{error}</p> : <p className={styles.muted}>Loading…</p>}
            </>
        );
    }

    const p = helper.profile;
    return (
        <>
            <Link href="/admin/helpers" className={styles.backLink}>← Helpers</Link>
            <div className={styles.pageHead}>
                <h1>{helper.name}</h1>
                <span className={helper.deactivatedAt ? `${styles.badge} ${styles.badgeWarn}` : `${styles.badge} ${styles.badgeOk}`}>
                    {helper.deactivatedAt ? `Deactivated ${formatWhen(helper.deactivatedAt)}` : "Active"}
                </span>
            </div>
            {notice && <p role="status" className={styles.notice}>{notice}</p>}
            {error && <p role="alert" className={styles.error}>{error}</p>}

            {/* Keyed by the saved helper, so the fields show what the server kept */}
            <form key={JSON.stringify(helper)} className={styles.card} onSubmit={handleSave}>
                <h2>Login</h2>
                <div className={styles.formGrid}>
                    <TextField label="Full name" name="name" required maxLength={150} defaultValue={helper.name}/>
                    <TextField label="Email" name="email_readonly" readOnly defaultValue={helper.email} hint="Can't be changed here"/>
                    <TextField
                        label="Phone"
                        name="phone_number"
                        type="tel"
                        required
                        pattern="\+[1-9][0-9]{6,14}"
                        title="International format, e.g. +919876543210"
                        defaultValue={helper.phoneNumber ?? ""}
                    />
                </div>
                <ProfileFields helper={helper}/>
                <div className={styles.actions}>
                    <button type="submit" className={styles.button} disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
                </div>
            </form>

            <section className={styles.card} aria-labelledby="account-heading">
                <h2 id="account-heading">Account</h2>
                <p className={styles.muted}>
                    {helper.upcomingJobs > 0
                        ? `${helper.upcomingJobs} upcoming job${helper.upcomingJobs === 1 ? "" : "s"}. Move them to another helper before deactivating.`
                        : "No upcoming jobs."}
                </p>
                <div className={styles.actions}>
                    {!helper.deactivatedAt && p?.cognitoUsername && (
                        <button type="button" className={styles.ghostButton} disabled={busy} onClick={() => run("/resend-invite", {}, "Invite sent again with a new temporary password.")}>
                            Resend invite
                        </button>
                    )}
                    {helper.deactivatedAt ? (
                        <button type="button" className={styles.ghostButton} disabled={busy} onClick={() => run("/reactivate", {}, "Reactivated. They can sign in again.")}>
                            Reactivate
                        </button>
                    ) : (
                        <button
                            type="button"
                            className={styles.dangerButton}
                            disabled={busy}
                            onClick={() => {
                                if (window.confirm(`Deactivate ${helper.name}? They won't be able to sign in or be given new jobs.`)) {
                                    run("/deactivate", {}, "Deactivated. They can no longer sign in.");
                                }
                            }}
                        >
                            Deactivate
                        </button>
                    )}
                    <button type="button" className={styles.dangerButton} disabled={busy} onClick={() => handleDelete(helper)}>
                        {helper.customerAccount ? "Remove helper role" : "Delete helper"}
                    </button>
                </div>
                <p className={styles.muted}>
                    {helper.customerAccount
                        ? "They also have a customer account, so removing them keeps their login and bookings as a customer."
                        : "Deleting removes their login too. Helpers with past jobs can only be deactivated."}
                </p>
            </section>
        </>
    );
}

// ---- The profile half of both forms

function ProfileFields({ helper }: { helper?: AdminHelper }) {
    const p = helper?.profile;
    return (
        <>
            <h2>Profile</h2>
            <div className={styles.formGrid}>
                <TextField label="Title" name="title" maxLength={80} defaultValue={p?.title ?? "Professional Helper"}/>
                <TextField label="Location" name="location" maxLength={120} placeholder="Thiruvalla, Kerala" defaultValue={p?.location ?? ""}/>
                <TextField label="Date of birth" name="date_of_birth" type="date" max={today()} defaultValue={p?.dateOfBirth ?? ""} hint="Their age is shown, not the date"/>
                <TextField label="Experience (years)" name="experience_years" type="number" min={0} max={80} defaultValue={p?.experienceYears ?? ""}/>
                <TextField
                    label="Languages"
                    name="languages"
                    placeholder="Malayalam, English, Hindi"
                    defaultValue={p?.languages.join(", ") ?? ""}
                    hint="Separate with commas"
                    className={styles.wide}
                />
                <label className={`${styles.field} ${styles.wide}`}>
                    About
                    <textarea name="about" maxLength={4000} defaultValue={p?.about ?? ""} placeholder="Their experience, what they're good at, how they work with families…"/>
                </label>
                <fieldset className={`${styles.fieldset} ${styles.wide}`}>
                    <legend>Skills &amp; services</legend>
                    <div className={styles.checks}>
                        {HELPER_SKILLS.map((s) => (
                            <label key={s.value} className={styles.check}>
                                <input type="checkbox" name="skills" value={s.value} defaultChecked={p?.skills.includes(s.value)}/>
                                {s.label}
                            </label>
                        ))}
                    </div>
                </fieldset>
                <fieldset className={`${styles.fieldset} ${styles.wide}`}>
                    <legend>Verification</legend>
                    <div className={styles.checks}>
                        <label className={styles.check}>
                            <input type="checkbox" name="id_verified" defaultChecked={p?.idVerified}/> ID verified
                        </label>
                        <label className={styles.check}>
                            <input type="checkbox" name="police_verified" defaultChecked={p?.policeVerified}/> Police check done
                        </label>
                    </div>
                </fieldset>
            </div>
        </>
    );
}

function TextField({ label, hint, className, ...input }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
    return (
        <label className={`${styles.field} ${className ?? ""}`}>
            {label}
            <input {...input}/>
            {hint && <span className={styles.hint}>{hint}</span>}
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
