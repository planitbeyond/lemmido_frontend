"use client";

// Helper management in the admin dashboard: the list, adding a helper (they're emailed
// an invite), and editing, deactivating or deleting one. The backend routes are
// /admin/helpers (lemmido_backend apps/api/src/routes/admin-helpers.ts).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AdminAlert, BookingRow } from "../../lib/admin-api";
import { bookingHref, type TimelineOrigin } from "../../lib/admin-navigation";
import { HELPER_SKILLS, skillLabel } from "../staff/helper-skills";
import { staffApi } from "../staff/staff-api";
import { AdminBackLink, AdminShell, formatWhen, NoticeBar, Pill, serviceTitle, statusOf, useAdminData, type Notice } from "./admin-shared";
import { ChevronRightIcon, SearchIcon } from "../dashboard/dashboard-icons";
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
            <AdminBackLink href={back.href} label={`Back to ${back.label}`}/>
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
    const { data, error, reload } = useAdminData<{ helpers: AdminHelper[] }>("/helpers");
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState("All");
    const helpers = data?.helpers ?? [];
    const active = helpers.filter((h) => !h.deactivatedAt).length;
    const counts = { All: helpers.length, Active: active, Deactivated: helpers.length - active };
    const term = query.trim().toLowerCase();
    const shown = helpers.filter((h) => {
        if (status !== "All" && status !== (h.deactivatedAt ? "Deactivated" : "Active")) return false;
        if (!term) return true;
        return [h.name, h.email, h.phoneNumber, h.profile?.location, ...(h.profile?.skills.map(skillLabel) ?? [])]
            .some((value) => value?.toLowerCase().includes(term));
    });

    return (
        <HelpersShell adminName={adminName} back={{ href: "/admin", label: "Admin dashboard" }}>
            <header className={base.greeting}>
                <h1>Helpers</h1>
                <Link href={HELPERS_HREF + "/new"} className={base.btnRed}>
                    <span aria-hidden="true" className={own.plus}>+</span> Add helper
                </Link>
            </header>
            {error && (
                <div className={styles.actions} role="alert">
                    <p className={styles.noticeBad}>{error}</p>
                    <button className={base.btnOutline} onClick={reload}>Try again</button>
                </div>
            )}
            {!data && !error && <p className={base.muted} role="status">Loading helpers&hellip;</p>}
            {data && (
                <section className={own.directory} aria-label="Helper directory">
                    <div className={own.toolbar}>
                        <div className={own.filters} role="group" aria-label="Account status">
                            {Object.entries(counts).map(([label, count]) => (
                                <button key={label} aria-pressed={status === label} onClick={() => setStatus(label)}>
                                    {label} <span>{count}</span>
                                </button>
                            ))}
                        </div>
                        <div className={styles.searchField} role="search">
                            <SearchIcon size={17}/>
                            <input type="search" aria-label="Search by name, email, phone, location or skill"
                                placeholder="Search helpers, skills or location" value={query} onChange={(e) => setQuery(e.target.value)}/>
                            {query && <button onClick={() => setQuery("")}>Clear</button>}
                        </div>
                    </div>
                    <span className={base.srOnly} role="status">{shown.length} helpers shown</span>
                    {helpers.length === 0 ? (
                        <p className={own.empty}>No helpers yet. Select Add helper to send the first invite.</p>
                    ) : shown.length === 0 ? (
                        <div className={own.empty}>
                            <p>No helpers match these filters.</p>
                            <button className={base.btnOutline} onClick={() => {
                                setQuery("");
                                setStatus("All");
                            }}>Clear filters</button>
                        </div>
                    ) : (
                        <>
                            <div className={own.columns} aria-hidden="true">
                                <span>Helper</span><span>Contact</span><span>Skills</span><span>Upcoming jobs</span><span>Status</span>
                            </div>
                            <ul>
                                {shown.map((h) => (
                                    <li key={h.id}>
                                        <Link href={helperHref(h.id)} className={own.row}>
                                            <span className={own.identity}>
                                                <span className={own.avatar} aria-hidden="true">{initials(h.name)}</span>
                                                <span className={own.rowMain}>
                                                    <strong className={own.rowTitle}>{h.name}</strong>
                                                    {h.profile?.location && <span>{h.profile.location}</span>}
                                                </span>
                                            </span>
                                            <span className={own.contact}>
                                                <span>{h.email}</span>
                                                <span>{h.phoneNumber}</span>
                                            </span>
                                            <span className={own.tags}>
                                                {h.profile?.skills.length ? h.profile.skills.map((skill) => (
                                                    <span key={skill} className={own.tag}>{skillLabel(skill)}</span>
                                                )) : <span className={own.noSkills}>No skills listed</span>}
                                            </span>
                                            <span className={own.jobs}>
                                                {h.upcomingJobs} <span>upcoming {h.upcomingJobs === 1 ? "job" : "jobs"}</span>
                                            </span>
                                            <span className={own.status}><StatusPill helper={h}/></span>
                                            <ChevronRightIcon size={17} className={own.arrow}/>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </section>
            )}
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
                    <p>We&apos;ll email the helper a temporary password to use on their first sign-in.</p>
                </div>
            </section>
            <NoticeBar notice={notice}/>
            <form className={own.stack} onSubmit={handleSubmit}>
                <section className={base.card} aria-labelledby="login-heading">
                    <h2 id="login-heading" className={base.cardTitle}>Contact details</h2>
                    <div className={own.grid}>
                        <TextField label="Full name" name="name" required maxLength={150} autoComplete="off"/>
                        <TextField label="Email" name="email" type="email" required autoComplete="off" hint="Used for sign-in and the invitation"/>
                        <PhoneField hint="Include the country code, e.g. +919876543210"/>
                    </div>
                </section>
                <ProfileCard/>
                <div className={own.submit}>
                    <Link className={base.btnOutline} href={HELPERS_HREF}>Cancel</Link>
                    <button type="submit" className={base.btnRed} disabled={busy}>{busy ? "Adding…" : "Add helper and send invite"}</button>
                </div>
            </form>
        </HelpersShell>
    );
}

// ---- /admin/helpers/[id]

export function EditHelper({ adminName, helperId, invited, timeline }: {
    adminName: string;
    helperId: string;
    invited: boolean;
    timeline?: TimelineOrigin;
}) {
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

            <HelperTimeline key={JSON.stringify(timeline) ?? helper.id} helperId={helper.id} origin={timeline}/>

            {/* Keyed by the saved helper, so the fields show what the server kept */}
            <form key={JSON.stringify(helper)} className={own.stack} onSubmit={handleSave}>
                <section className={base.card} aria-labelledby="login-heading">
                    <h2 id="login-heading" className={base.cardTitle}>Contact details</h2>
                    <div className={own.grid}>
                        <TextField label="Full name" name="name" required maxLength={150} defaultValue={helper.name}/>
                        <TextField label="Email" name="email" type="email" disabled value={helper.email} hint="Can't be changed here"/>
                        <PhoneField defaultValue={helper.phoneNumber ?? ""}/>
                    </div>
                </section>
                <ProfileCard helper={helper}/>
                <div className={own.submit}>
                    <Link className={base.btnOutline} href={HELPERS_HREF}>Cancel</Link>
                    <button type="submit" className={base.btnRed} disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
                </div>
            </form>

            <section className={base.card} aria-labelledby="account-heading">
                <div className={base.cardHead}>
                    <h2 id="account-heading" className={base.cardTitle}>Account access</h2>
                    <span className={base.muted}>
                        {helper.upcomingJobs > 0 ? `${helper.upcomingJobs} upcoming job${helper.upcomingJobs === 1 ? "" : "s"}` : "No upcoming jobs"}
                    </span>
                </div>
                {helper.upcomingJobs > 0 && (
                    <p className={base.muted}>Move their upcoming jobs to another helper before deactivating or removing this helper.</p>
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
                        <button type="button" className={base.btnOutline} disabled={busy || helper.upcomingJobs > 0} onClick={() => setAsking("deactivate")}>Deactivate</button>
                    )}
                    <button type="button" className={`${base.btnOutline} ${own.danger}`} disabled={busy || helper.upcomingJobs > 0} onClick={() => setAsking("delete")}>
                        {helper.customerAccount ? "Remove helper role" : "Delete helper"}
                    </button>
                </div>

                {asking && (
                    <div className={own.ask} role="alertdialog" aria-labelledby="ask-text">
                        <p id="ask-text">
                            {asking === "deactivate"
                                ? `Deactivate ${helper.name}? They won't be able to sign in or be given new jobs.`
                                : helper.customerAccount
                                    ? `Remove ${helper.name} as a helper? Their customer account stays active.`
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

type TimelineJob = Pick<BookingRow, "bookingId" | "customerName" | "destination" | "serviceType" | "jobStatus" | "approvalStatus">
    & { jobStartsAt: string; endsAt: string };

const calendarDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
const dayLabel = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", dateStyle: "full" });
const clockLabel = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });

function timelineDates(first: number, last: number) {
    const now = Date.now();
    const day = (offset: number) => calendarDate.format(now + offset * 86400000);
    return { from: day(first), to: day(last) };
}

function HelperTimeline({ helperId, origin }: { helperId: string; origin?: TimelineOrigin }) {
    const [range, setRange] = useState(() => origin ? { from: origin.start, to: origin.end } : timelineDates(0, 6));
    const list = useRef<HTMLOListElement>(null);
    const selectedJob = useRef<HTMLAnchorElement>(null);
    const restored = useRef(false);
    const { from, to } = range;
    const valid = from && to && from <= to;
    const path = valid ? `/helpers/${encodeURIComponent(helperId)}/jobs?from=${from}&to=${to}` : null;
    const { data, error, reload } = useAdminData<{ jobs: TimelineJob[] }>(path);

    function rememberPosition(job: string) {
        try {
            sessionStorage.setItem("admin:timeline", JSON.stringify({
                helperId, job, from, to, page: window.scrollY, offset: list.current?.scrollTop,
            }));
        } catch {
            // The URL still identifies the job when browser storage is unavailable.
        }
    }

    useLayoutEffect(() => {
        if (!origin || !data || restored.current) return;
        restored.current = true;
        if (origin.start !== from || origin.end !== to) return;
        const link = selectedJob.current;
        if (!link || !list.current) {
            document.getElementById("timeline-heading")?.scrollIntoView({ block: "center" });
            return;
        }
        link.focus({ preventScroll: true });
        try {
            const saved = JSON.parse(sessionStorage.getItem("admin:timeline") ?? "null");
            if (saved?.helperId === helperId && saved.job === origin.job && saved.from === from && saved.to === to) {
                list.current.scrollTop = saved.offset;
                window.scrollTo(0, saved.page);
            }
        } catch {
            // Fall back to the selected row.
        }
        link.scrollIntoView({ block: "nearest" });
    }, [origin, data, helperId, from, to]);

    return (
        <section className={base.card} aria-labelledby="timeline-heading">
            <div className={own.timelineHead}>
                <h2 className={base.cardTitle} id="timeline-heading">Job timeline</h2>
                <div className={own.periods}>
                    <button onClick={() => setRange(timelineDates(-6, 0))}>Last 7 days</button>
                    <button onClick={() => setRange(timelineDates(0, 0))}>Today</button>
                    <button onClick={() => setRange(timelineDates(0, 6))}>Next 7 days</button>
                </div>
            </div>
            <div className={own.dates}>
                <label className={styles.field}>From
                    <input type="date" value={from} onChange={(e) => setRange({ ...range, from: e.target.value })}/>
                </label>
                <label className={styles.field}>To
                    <input type="date" value={to} onChange={(e) => setRange({ ...range, to: e.target.value })}/>
                </label>
                <p className={base.muted} role="status">
                    {data && valid && `${data.jobs.length} ${data.jobs.length === 1 ? "job" : "jobs"} · `}All times in IST
                </p>
            </div>
            {!valid ? (
                <p role="alert" className={styles.noticeBad}>{from && to ? "Choose an end date on or after the start date." : "Choose both dates."}</p>
            ) : error ? (
                <div role="alert" className={styles.actions}>
                    <p>{error}</p>
                    <button className={base.btnOutline} onClick={reload}>Try again</button>
                </div>
            ) : !data ? (
                <p role="status" className={base.muted}>Loading jobs…</p>
            ) : !data.jobs.length ? (
                <p className={own.empty}>No jobs assigned for these dates.</p>
            ) : (
                <ol className={own.timeline} ref={list}>
                    {data.jobs.map((job, index) => {
                        const start = new Date(job.jobStartsAt);
                        const end = new Date(job.endsAt);
                        const previous = data.jobs[index - 1];
                        const day = dayLabel.format(start);
                        const status = statusOf(job.approvalStatus, job.jobStatus);
                        return (
                            <li key={job.bookingId}>
                                {(!previous || day !== dayLabel.format(new Date(previous.jobStartsAt))) && <h3>{day}</h3>}
                                <Link
                                    className={own.job}
                                    ref={job.bookingId === origin?.job ? selectedJob : undefined}
                                    href={bookingHref(job.bookingId, { helperId, start: from, end: to, job: job.bookingId })}
                                    onClick={() => rememberPosition(job.bookingId)}
                                >
                                    <span className={own.hours}>
                                        {clockLabel.format(start)} – {clockLabel.format(end)}
                                        {day !== dayLabel.format(end) && <small>Ends {dayLabel.format(end)}</small>}
                                    </span>
                                    <span className={own.rowMain}>
                                        <strong className={own.rowTitle}>{serviceTitle(job.serviceType)}</strong>
                                        {[job.customerName, job.destination].filter(Boolean).join(" · ")}
                                    </span>
                                    <Pill tone={status.tone}>{status.label}</Pill>
                                    <ChevronRightIcon size={16}/>
                                </Link>
                            </li>
                        );
                    })}
                </ol>
            )}
        </section>
    );
}

// ---- The profile half of both forms

function ProfileCard({ helper }: { helper?: AdminHelper }) {
    const p = helper?.profile;
    return (
        <section className={base.card} aria-labelledby="profile-heading">
            <h2 id="profile-heading" className={base.cardTitle}>Helper profile</h2>
            <p className={base.muted}>These details appear on the helper dashboard.</p>
            <div className={own.grid}>
                <TextField label="Title" name="title" maxLength={80} defaultValue={p?.title ?? "Professional Helper"}/>
                <TextField label="Location" name="location" maxLength={120} placeholder="Thiruvalla, Kerala" defaultValue={p?.location ?? ""}/>
                <TextField label="Date of birth" name="date_of_birth" type="date" max={today()} defaultValue={p?.dateOfBirth ?? ""} hint="Only the age appears on the dashboard"/>
                <TextField label="Experience (years)" name="experience_years" type="number" min={0} max={80} defaultValue={p?.experienceYears ?? ""}/>
                <TextField label="Languages" name="languages" placeholder="Malayalam, English, Hindi" defaultValue={p?.languages.join(", ") ?? ""} hint="Separate with commas" wide/>
                <label className={`${styles.field} ${own.wide}`}>
                    <span>About</span>
                    <textarea name="about" rows={3} maxLength={4000} defaultValue={p?.about ?? ""} placeholder="Their experience, what they're good at, how they work with families…"/>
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
            <span>{label}{input.required && <span className={own.required} aria-hidden="true"> *</span>}</span>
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
