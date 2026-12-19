"use client";

import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import LoginForm from "../login/login-form";
import { CalendarIcon, PersonIcon, WalletIcon } from "./dashboard-icons";
import styles from "./signed-out.module.css";

const DASHBOARD = "/dashboard";
const LOGIN_HREF = `/login?callbackURL=${encodeURIComponent(DASHBOARD)}`;
const SIGNUP_HREF = `/signup?callbackURL=${encodeURIComponent(DASHBOARD)}`;

// What the dashboard has, for the cards (desktop) and chips (phones)
const FEATURES = [
    { title: "Bookings", text: "Upcoming visits and live tracking", chip: "Live tracking", Icon: CalendarIcon },
    { title: "Payments", text: "Quotes and payments", chip: "Payments", Icon: WalletIcon },
    { title: "Profile", text: "Your details and who you book for", chip: "Your details", Icon: PersonIcon },
];

// The dashboard for someone who isn't signed in.
//  - Desktop: the heading and what's inside on the left, the log in form on the right.
//  - Phones: a blurred outline of the dashboard, with a sheet over it that sends them
//    to the log in or sign up page.
export default function SignedOut() {
    return (
        <div className={styles.page}>
            <header className={styles.top}>
                <Link href="/" aria-label="Lemmido home" className={styles.logo}>
                    <Image src="/landing/logo.svg" alt="Lemmido" width={120} height={26} unoptimized priority/>
                </Link>
                <Link href="/#services" className={styles.topLink}>Browse services</Link>
            </header>

            {/* Desktop */}
            <div className={styles.desktop}>
                <section className={styles.intro} aria-labelledby="signed-out-heading">
                    <h1 id="signed-out-heading">Your Lemmido dashboard</h1>
                    <p className={styles.lead}>Sign in to see your bookings, payments and profile.</p>
                    <ul className={styles.features}>
                        {FEATURES.map(({ title, text, Icon }) => (
                            <li key={title}>
                                <Icon size={20}/>
                                <strong>{title}</strong>
                                <span>{text}</span>
                            </li>
                        ))}
                    </ul>
                </section>
                <div className={styles.formCard}>
                    {/* LoginForm reads ?callbackURL=, which needs a Suspense boundary */}
                    <Suspense>
                        <LoginForm embedded callbackURL={DASHBOARD}/>
                    </Suspense>
                </div>
            </div>

            {/* Phones */}
            <div className={styles.mobile}>
                <div className={styles.skeleton} aria-hidden="true">
                    <span className={styles.skTitle}/>
                    <div className={styles.skPair}><span/><span className={styles.skDark}/></div>
                    <span className={styles.skWide}/>
                    <div className={styles.skTriple}><span/><span/><span/></div>
                    <span className={styles.skWide}/>
                </div>
                <section className={styles.sheet} aria-labelledby="signed-out-sheet-heading">
                    <span className={styles.handle} aria-hidden="true"/>
                    <h1 id="signed-out-sheet-heading">Your Lemmido dashboard</h1>
                    <p className={styles.lead}>Sign in to see your bookings, payments and profile.</p>
                    <ul className={styles.chips}>
                        {FEATURES.map(({ chip }) => <li key={chip}>{chip}</li>)}
                    </ul>
                    <Link href={LOGIN_HREF} className={styles.primary}>Sign in</Link>
                    <Link href={SIGNUP_HREF} className={styles.secondary}>Create an account</Link>
                    <p className={styles.foot}>
                        Just looking? <Link href="/#services">Browse services</Link>
                    </p>
                </section>
            </div>
        </div>
    );
}
