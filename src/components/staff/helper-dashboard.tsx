"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Kumbh_Sans } from "next/font/google";
import { HELPER_SKILLS, type HelperSkill } from "./helper-skills";
import { staffApi } from "./staff-api";
import styles from "./helper-dashboard.module.css";

const kumbh = Kumbh_Sans({ subsets: ["latin"], weight: ["600"] });

// GET /helper/profile: what the admin entered when adding them
export type HelperProfile = {
    name: string;
    email: string;
    phoneNumber: string | null;
    image: string | null;
    title: string;
    age: number | null;
    experienceYears: number | null;
    location: string | null;
    about: string | null;
    skills: string[];
    languages: string[];
    idVerified: boolean;
    policeVerified: boolean;
};

const SKILL_ICON: Record<HelperSkill, SkillIcon> = {
    elderly_care: "care",
    driver: "car",
    companion: "companion",
    local_guide: "location",
};

type SkillIcon = "care" | "car" | "companion" | "location";

// The helper's home: their profile as the admin set it up, and a way into their jobs
export default function HelperDashboard() {
    const [profile, setProfile] = useState<HelperProfile | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        staffApi<{ profile: HelperProfile }>("/helper/profile", { signal: controller.signal }).then((res) => {
            if (controller.signal.aborted) return;
            if (res.error) setError(res.error);
            else setProfile(res.data!.profile);
        });
        return () => controller.abort();
    }, []);

    if (error) return <p role="alert" className={styles.loadError}>{error}</p>;
    if (!profile) return <p className={styles.loading}>Loading your profile…</p>;
    return <Profile profile={profile}/>;
}

function Profile({ profile }: { profile: HelperProfile }) {
    const [aboutOpen, setAboutOpen] = useState(false);
    const initials = profile.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
    const facts = [
        profile.age !== null ? `Age: ${profile.age}` : null,
        profile.experienceYears !== null ? `Experience: ${profile.experienceYears}+ year${profile.experienceYears === 1 ? "" : "s"}` : null,
        profile.location ? `Location : ${profile.location}` : null,
    ].filter((f): f is string => f !== null);
    const skills = HELPER_SKILLS.filter((s) => profile.skills.includes(s.value));
    const verifications = [profile.idVerified && "ID Verified", profile.policeVerified && "Police Verified"].filter(
        (v): v is string => Boolean(v),
    );

    return (
        <div className={styles.page}>
            <section className={styles.hero}>
                <div className={styles.avatar}>
                    {profile.image
                        // eslint-disable-next-line @next/next/no-img-element -- user photos can come from any host
                        ? <img src={profile.image} alt=""/>
                        : <span aria-hidden="true">{initials || "?"}</span>}
                </div>

                <div className={styles.identity}>
                    <div>
                        <h1 className={styles.name}>{profile.name}</h1>
                        <p className={styles.title}>{profile.title}</p>
                    </div>
                    <p className={styles.staffTag}><StaffIcon/> Lemmido Staff</p>
                    {facts.length > 0 && (
                        <ul className={styles.facts}>
                            {facts.map((f) => <li key={f}>{f}</li>)}
                        </ul>
                    )}
                </div>

                <Link href="/helper/jobs" className={`${styles.primary} ${kumbh.className}`}>
                    View assigned jobs <ArrowRight/>
                </Link>
            </section>

            <section className={styles.about} aria-labelledby="about-heading">
                <h2 id="about-heading" className={styles.heading}>About</h2>
                {profile.about ? (
                    <>
                        <p className={aboutOpen ? styles.aboutText : `${styles.aboutText} ${styles.clamped}`}>{profile.about}</p>
                        {profile.about.length > 320 && (
                            <button type="button" className={styles.more} onClick={() => setAboutOpen((o) => !o)} aria-expanded={aboutOpen}>
                                {aboutOpen ? "Show less" : "...more"}
                            </button>
                        )}
                    </>
                ) : (
                    <p className={styles.aboutText}>Your profile is still being set up. Lemmido will add your details soon.</p>
                )}
            </section>

            <div className={styles.columns}>
                <div className={styles.column}>
                    <section aria-labelledby="skills-heading">
                        <h2 id="skills-heading" className={styles.heading}>Skills &amp; Services</h2>
                        {skills.length > 0 ? (
                            <ul className={styles.skills}>
                                {skills.map((s) => (
                                    <li key={s.value} className={styles.skill}>
                                        <span className={styles.skillIcon}><SkillGlyph icon={SKILL_ICON[s.value]}/></span>
                                        {s.label}
                                    </li>
                                ))}
                            </ul>
                        ) : <p className={styles.empty}>None added yet.</p>}
                    </section>

                    <section aria-labelledby="verify-heading">
                        <h2 id="verify-heading" className={styles.heading}>Verification Details</h2>
                        {verifications.length > 0 ? (
                            <ul className={styles.pills}>
                                {verifications.map((v) => (
                                    <li key={v} className={styles.pill}>{v} <VerifiedIcon/></li>
                                ))}
                            </ul>
                        ) : <p className={styles.empty}>Not verified yet.</p>}
                    </section>
                </div>

                <section className={styles.column} aria-labelledby="lang-heading">
                    <h2 id="lang-heading" className={styles.heading}>Languages Spoken</h2>
                    {profile.languages.length > 0 ? (
                        <ul className={styles.pills}>
                            {profile.languages.map((l) => <li key={l} className={styles.pill}>{l}</li>)}
                        </ul>
                    ) : <p className={styles.empty}>None added yet.</p>}
                </section>
            </div>
        </div>
    );
}

function ArrowRight() {
    return (
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M4.2 10h11.6M11 5l5 5-5 5" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
    );
}

function StaffIcon() {
    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="2.5" y="7" width="19" height="13" rx="2" stroke="#000" strokeWidth="1.8"/>
            <path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M2.5 12.5h19" stroke="#000" strokeWidth="1.8"/>
            <circle cx="12" cy="12.5" r="1.6" fill="#000"/>
        </svg>
    );
}

function VerifiedIcon() {
    return (
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="10" fill="#E8193C"/>
            <path d="M7.5 12.3l3 3 6-6.3" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
    );
}

function SkillGlyph({ icon }: { icon: SkillIcon }) {
    const red = "#E8193C";
    switch (icon) {
        case "care":
            return (
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M6.4 1.6h3.2v4.8h4.8v3.2H9.6v4.8H6.4V9.6H1.6V6.4h4.8z" fill={red}/>
                </svg>
            );
        case "car":
            return (
                <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                        d="M5.6 5.2A2 2 0 0 1 7.5 4h9a2 2 0 0 1 1.9 1.2L20 9.5h.5A1.5 1.5 0 0 1 22 11v6a1 1 0 0 1-1 1h-1v1.5a1.5 1.5 0 0 1-3 0V18H7v1.5a1.5 1.5 0 0 1-3 0V18H3a1 1 0 0 1-1-1v-6a1.5 1.5 0 0 1 1.5-1.5H4zM6.3 9.5h11.4l-1.1-3.2a.5.5 0 0 0-.5-.3H7.9a.5.5 0 0 0-.5.3zM6.5 15a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm11 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"
                        fill={red}
                    />
                </svg>
            );
        case "companion":
            return (
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
                    <circle cx="11" cy="6.4" r="4" stroke={red} strokeWidth="1.5"/>
                    <path d="M4.9 19.9c0-3.4 2.7-6.2 6.1-6.2s6.1 2.8 6.1 6.2" stroke={red} strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
            );
        case "location":
            return (
                <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                        d="M12 1.6a8.2 8.2 0 0 0-8.2 8.2c0 6.1 7.2 12.1 7.5 12.4a1.1 1.1 0 0 0 1.4 0c.3-.3 7.5-6.3 7.5-12.4A8.2 8.2 0 0 0 12 1.6zm0 11.4a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4z"
                        fill={red}
                    />
                </svg>
            );
    }
}
