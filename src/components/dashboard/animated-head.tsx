import styles from "./animated-head.module.css";

// The profile picture for a customer without a photo: a cartoon head on cream, in a
// black top, that pops in, sways gently and blinks, and nods with a bigger smile when
// pointed at. The same drawing as the person cards' stand-in (customer-card.tsx).
// Still for anyone who asks for reduced motion.
export default function AnimatedHead({ className }: { className?: string }) {
    return (
        <span className={className ? `${styles.head} ${className}` : styles.head} aria-hidden="true">
            <svg viewBox="0 0 64 64" width="100%" height="100%">
                <rect width="64" height="64" fill="#f4ead2"/>
                {/* Shoulders and collar stay put; everything above sways */}
                <path d="M10 64c1-11 10-17 22-17s21 6 22 17z" fill="#1f1f1f"/>
                <path d="M27 47h10l-5 7z" fill="#fff" opacity="0.9"/>
                <g className={styles.sway}>
                    <rect x="27.5" y="38" width="9" height="10" rx="4" fill="#e9b48f"/>
                    <ellipse cx="32" cy="29" rx="12" ry="13" fill="#f6c9a5"/>
                    <circle cx="20" cy="30" r="2.6" fill="#f1bb94"/>
                    <circle cx="44" cy="30" r="2.6" fill="#f1bb94"/>
                    <path d="M19.5 27c-1-9 5-15 12.5-15s14 5 12.5 15c-2-4-5-6.5-9-7-4 3-10 4.5-16 7z" fill="#3a2a22"/>
                    <g className={styles.eyes}>
                        <circle cx="27" cy="30" r="1.6" fill="#2b2f44"/>
                        <circle cx="37" cy="30" r="1.6" fill="#2b2f44"/>
                    </g>
                    <circle cx="24.5" cy="34.5" r="2" fill="#f19c93" opacity="0.55"/>
                    <circle cx="39.5" cy="34.5" r="2" fill="#f19c93" opacity="0.55"/>
                    <path className={styles.smile} d="M28.5 35.5q3.5 3 7 0" stroke="#2b2f44" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
                    <path className={styles.grin} d="M28 35q4 4.5 8 0z" fill="#2b2f44"/>
                </g>
            </svg>
        </span>
    );
}
